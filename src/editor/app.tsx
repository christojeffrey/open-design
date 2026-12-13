import { getDefaultStore, useAtomValue } from "jotai";
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { PAGE_SUFFIX } from "../core/project";
import type { ServerMessage } from "../server/server";
import { arrowKey, copySelection, cutSelection, paste, selectParent } from "./actions";
import { Canvas } from "./canvas";
import { commandFor, eventKey } from "./commands";
import { Inspector } from "./inspector";
import { LeftPanel } from "./layers";
import { CommandPalette, ContextMenu, ModalHost, Shortcuts, Toast } from "./menus";
import { externalCommentsChange, externalPageChange, loadProject } from "./page-edits";
import { Play, ProblemsPanel, Resizer, Toolbar, TopBar, ZoomControls } from "./panels";
import { prefsAtom } from "./prefs.atoms";
import { cssErrorAtom, cssVersionAtom, currentPageAtom, pageNameAtom, primarySelectionAtom, rootAtom, saveStateAtom, select, selectedAtom } from "./project.atoms";
import { commentThreadAtom, menuAtom, modalAtom, paletteOpenAtom, playStackAtom, problemsOpenAtom, setTool, shortcutsOpenAtom, toolAtom } from "./ui.atoms";
import { isTyping } from "./ui";
import { followHash, writeHashOnSelectionChange } from "./url-hash";

const store = getDefaultStore();

function connect(): void {
	const socket = new WebSocket(`${location.origin.replace("http", "ws")}/ws`);
	socket.onmessage = (event) => {
		const message: ServerMessage = JSON.parse(event.data);
		if (message.type === "page") externalPageChange(message.name, message.text);
		if (message.type === "remove") externalPageChange(message.name, null);
		if (message.type === "comments") externalCommentsChange(message.name, message.text);
		if (message.type === "css") {
			store.set(cssVersionAtom, message.version);
			store.set(cssErrorAtom, message.error);
		}
	};
	socket.onclose = () => {
		store.set(saveStateAtom, { status: "error", message: "The server stopped. Reconnecting…" });
		setTimeout(async () => {
			try {
				loadProject(await (await fetch("/api/project")).json());
				store.set(saveStateAtom, { status: "saved", message: "" });
				connect();
			} catch {
				socket.onclose?.(new CloseEvent("close"));
			}
		}, 1000);
	};
}

/** Closes or leaves the innermost thing that is open. */
function escape(): void {
	if (store.get(menuAtom)) store.set(menuAtom, null);
	else if (store.get(commentThreadAtom)) store.set(commentThreadAtom, null);
	else if (store.get(problemsOpenAtom)) store.set(problemsOpenAtom, false);
	else if (store.get(toolAtom) !== "move") setTool("move");
	else if (store.get(selectedAtom).length > 1) select(store.get(primarySelectionAtom));
	else selectParent();
}

const ARROW_DIRECTIONS: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

function onKeyDown(event: KeyboardEvent): void {
	const playStack = store.get(playStackAtom);
	if (playStack) {
		if (event.key === "Escape") store.set(playStackAtom, null);
		if (event.key === "Backspace") store.set(playStackAtom, playStack.length > 1 ? playStack.slice(0, -1) : null);
		return;
	}
	if (store.get(modalAtom) || store.get(paletteOpenAtom)) return;
	if (store.get(shortcutsOpenAtom)) {
		if (event.key === "Escape") store.set(shortcutsOpenAtom, false);
		return;
	}
	if (isTyping() || (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]"))) return;
	if (event.key === "Escape") {
		event.preventDefault();
		escape();
		return;
	}
	const direction = ARROW_DIRECTIONS[event.key];
	if (direction && !event.metaKey && !event.ctrlKey && !event.altKey) {
		event.preventDefault();
		const step = event.shiftKey ? 10 : 1;
		arrowKey(direction[0] * step, direction[1] * step);
		return;
	}
	const command = commandFor(eventKey(event));
	if (!command) return;
	event.preventDefault();
	if (command.enabled && !command.enabled()) return;
	store.set(menuAtom, null);
	command.run();
}

/** Whether a clipboard event belongs to a text field or a dialog, not to the canvas. */
function isClipboardForText(): boolean {
	return isTyping() || store.get(modalAtom) !== null;
}

function onCopy(event: ClipboardEvent): void {
	if (isClipboardForText()) return;
	const text = copySelection();
	if (text === null) return;
	event.clipboardData?.setData("text/plain", text);
	event.preventDefault();
}

function onCut(event: ClipboardEvent): void {
	if (isClipboardForText()) return;
	onCopy(event);
	cutSelection();
}

function onPaste(event: ClipboardEvent): void {
	if (isClipboardForText()) return;
	const text = event.clipboardData?.getData("text/plain");
	if (!text) return;
	event.preventDefault();
	paste(text);
}

function App() {
	const loaded = useAtomValue(rootAtom) !== "";
	const cssError = useAtomValue(cssErrorAtom);
	const pageName = useAtomValue(pageNameAtom);
	const prefs = useAtomValue(prefsAtom);
	const parseError = useAtomValue(currentPageAtom)?.error;

	useEffect(() => {
		document.title = pageName ? `${pageName} · open-design` : "open-design";
	}, [pageName]);

	useEffect(() => {
		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("copy", onCopy);
		window.addEventListener("cut", onCut);
		window.addEventListener("paste", onPaste);
		window.addEventListener("hashchange", followHash);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("copy", onCopy);
			window.removeEventListener("cut", onCut);
			window.removeEventListener("paste", onPaste);
			window.removeEventListener("hashchange", followHash);
		};
	}, []);

	if (!loaded) return <div className="pad muted">Loading…</div>;
	const columns = `${prefs.showLeft ? `${prefs.leftWidth}px` : ""} minmax(0, 1fr) ${prefs.showRight ? `${prefs.rightWidth}px` : ""}`;
	return (
		<div className="app">
			<TopBar />
			{cssError && (
				<div className="css-error">
					{cssError}. Frames use plain Tailwind until it compiles.
				</div>
			)}
			<div className="main" style={{ gridTemplateColumns: columns }}>
				{prefs.showLeft && (
					<aside className="side left">
						<LeftPanel />
						<Resizer prefKey="leftWidth" min={200} max={480} />
					</aside>
				)}
				<div className="center">
					{parseError && (
						<div className="parse-error">
							{pageName}
							{PAGE_SUFFIX}:{parseError.line}: {parseError.message}. The canvas shows the last good version.
						</div>
					)}
					<div className="canvas-wrap">
						<Canvas />
						<Toolbar />
						<ZoomControls />
						<ProblemsPanel />
					</div>
				</div>
				{prefs.showRight && (
					<aside className="side right">
						<Resizer prefKey="rightWidth" invert min={240} max={480} />
						<Inspector />
					</aside>
				)}
			</div>
			<Play />
			<ContextMenu />
			<ModalHost />
			<CommandPalette />
			<Shortcuts />
			<Toast />
		</div>
	);
}

writeHashOnSelectionChange();
loadProject(await (await fetch("/api/project")).json());
connect();
const rootElement = document.getElementById("root");
if (rootElement) createRoot(rootElement).render(<App />);

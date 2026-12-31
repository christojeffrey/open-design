import { getDefaultStore, useAtomValue } from "jotai";
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import type { Offset } from "../core/geometry";
import { PAGE_SUFFIX } from "../core/project";
import type { ProjectResponse, ServerMessage } from "../core/protocol";
import { moveOrReorderSelection, selectParent } from "./actions";
import { Canvas } from "./canvas";
import { copySelection, cutSelection, paste } from "./clipboard-actions";
import { CommandPalette } from "./command-palette";
import { commandForKey, eventKey, isEnabled } from "./commands";
import { Inspector } from "./inspector";
import { LeftPanel } from "./layers";
import { ContextMenu } from "./menus";
import { ModalHost } from "./modal-dialog";
import { setCommentsText, receivePageText, removePage, loadProject, saveOpenEdits } from "./page-edits";
import { PanelResizer } from "./panel-resizer";
import { TopBar, ZoomControls } from "./panels";
import { PlayOverlay } from "./play";
import { followStoredPreferences, preferencesAtom } from "./prefs.atoms";
import { ProblemsPanel } from "./problems-panel";
import { cssErrorAtom, cssVersionAtom, currentPageAtom, pageNameAtom, primarySelectionAtom, folderPathAtom, saveStateAtom, select, selectedPathsAtom } from "./project.atoms";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { Toast } from "./toast";
import { Toolbar } from "./toolbar";
import { commentThreadAtom, menuAtom, modalAtom, paletteOpenAtom, playFrameKeysAtom, problemsOpenAtom, setTool, shortcutsOpenAtom, toggleCommentTool, toolAtom } from "./ui.atoms";
import { eventElement, isTyping } from "./ui";
import { followHash, followSelectionInHash } from "./url-hash";
import { goBackInPlay, stepInPlay } from "./view-actions";

const store = getDefaultStore();

const ARROW_DIRECTIONS: Record<string, Offset> = { ArrowUp: { dx: 0, dy: -1 }, ArrowDown: { dx: 0, dy: 1 }, ArrowLeft: { dx: -1, dy: 0 }, ArrowRight: { dx: 1, dy: 0 } };

function connect(): void {
	const socketUrl = new URL("ws", location.href);
	socketUrl.protocol = location.protocol.replace("http", "ws");
	const socket = new WebSocket(socketUrl);
	socket.onmessage = (event) => {
		const message: ServerMessage = JSON.parse(event.data);
		if (message.type === "page") receivePageText(message.name, message.text);
		if (message.type === "remove") removePage(message.name);
		if (message.type === "comments") setCommentsText(message.name, message.text);
		if (message.type === "css") {
			store.set(cssVersionAtom, message.version);
			store.set(cssErrorAtom, message.error);
		}
	};
	socket.onclose = () => {
		store.set(saveStateAtom, { status: "error", message: "The server stopped. Reconnecting…" });
		setTimeout(async () => {
			try {
				await fetchProject();
				store.set(saveStateAtom, { status: "saved" });
				connect();
			} catch {
				const closeEvent = new CloseEvent("close");
				socket.onclose?.(closeEvent);
			}
		}, 1000);
	};
}

async function fetchProject(): Promise<void> {
	const response = await fetch("api/project");
	const projectResponse: ProjectResponse = await response.json();
	loadProject(projectResponse);
}

/** Escape closes the topmost thing that is open, else it moves the selection up. */
function closeTopmost(): void {
	if (store.get(menuAtom)) store.set(menuAtom, null);
	else if (store.get(commentThreadAtom)) store.set(commentThreadAtom, null);
	else if (store.get(problemsOpenAtom)) store.set(problemsOpenAtom, false);
	else if (store.get(toolAtom) !== "move") setTool("move");
	else if (store.get(selectedPathsAtom).length > 1) {
		const primaryPath = store.get(primarySelectionAtom);
		select(primaryPath);
	} else selectParent();
}

function closeTopmostInPlay(): void {
	if (store.get(commentThreadAtom)) store.set(commentThreadAtom, null);
	else if (store.get(toolAtom) === "comment") setTool("move");
	else store.set(playFrameKeysAtom, null);
}

function onKeyDown(event: KeyboardEvent): void {
	const playFrameKeys = store.get(playFrameKeysAtom);
	if (playFrameKeys) {
		const control = eventElement(event.target);
		if (control?.closest("textarea")) return;
		if (event.key === "Escape") closeTopmostInPlay();
		if (event.key === "Backspace") goBackInPlay();
		if (control?.closest("select")) return;
		const hasModifier = event.metaKey || event.ctrlKey || event.altKey;
		if (event.key.toLowerCase() === "c" && !hasModifier) toggleCommentTool();
		if (event.key === "ArrowLeft") stepInPlay(-1);
		const isSpaceOnStage = event.key === " " && !control?.closest("button, input");
		if (event.key === "ArrowRight" || isSpaceOnStage) stepInPlay(1);
		return;
	}
	if (store.get(modalAtom) || store.get(paletteOpenAtom)) return;
	if (store.get(shortcutsOpenAtom)) {
		if (event.key === "Escape") store.set(shortcutsOpenAtom, false);
		return;
	}
	if (isTyping() || eventElement(event.target)?.closest("input, textarea, select, [contenteditable]")) return;
	if (event.key === "Escape") {
		event.preventDefault();
		closeTopmost();
		return;
	}
	const direction = ARROW_DIRECTIONS[event.key];
	if (direction && !event.metaKey && !event.ctrlKey && !event.altKey) {
		event.preventDefault();
		const step = event.shiftKey ? 10 : 1;
		moveOrReorderSelection({ dx: direction.dx * step, dy: direction.dy * step });
		return;
	}
	const key = eventKey(event);
	const command = commandForKey(key);
	if (!command) return;
	event.preventDefault();
	if (!isEnabled(command)) return;
	store.set(menuAtom, null);
	command.run();
}

function isTypingOrInModal(): boolean {
	return isTyping() || store.get(modalAtom) !== null;
}

function onCopy(event: ClipboardEvent): void {
	if (isTypingOrInModal()) return;
	const text = copySelection();
	if (text === null) return;
	event.clipboardData?.setData("text/plain", text);
	event.preventDefault();
}

function onCut(event: ClipboardEvent): void {
	if (isTypingOrInModal()) return;
	onCopy(event);
	cutSelection();
}

function onPaste(event: ClipboardEvent): void {
	if (isTypingOrInModal()) return;
	const text = event.clipboardData?.getData("text/plain");
	if (!text) return;
	event.preventDefault();
	paste(text);
}

function App() {
	const loaded = useAtomValue(folderPathAtom) !== "";
	const cssError = useAtomValue(cssErrorAtom);
	const pageName = useAtomValue(pageNameAtom);
	const preferences = useAtomValue(preferencesAtom);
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
	const columns = `${preferences.showLeft ? `${preferences.leftWidth}px` : ""} minmax(0, 1fr) ${preferences.showRight ? `${preferences.rightWidth}px` : ""}`;
	return (
		<div className="app">
			<TopBar />
			{cssError && (
				<div className="css-error">
					{cssError}. Frames use plain Tailwind until it compiles.
				</div>
			)}
			<div className="main" style={{ gridTemplateColumns: columns }}>
				{preferences.showLeft && (
					<aside className="side left">
						<LeftPanel />
						<PanelResizer preferenceKey="leftWidth" min={200} max={480} />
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
				{preferences.showRight && (
					<aside className="side right">
						<PanelResizer preferenceKey="rightWidth" invert min={240} max={480} />
						<Inspector />
					</aside>
				)}
			</div>
			<PlayOverlay />
			<ContextMenu />
			<ModalHost />
			<CommandPalette />
			<ShortcutsDialog />
			<Toast />
		</div>
	);
}

followSelectionInHash();
followStoredPreferences();
window.saveOpenEdits = saveOpenEdits;
await fetchProject();
connect();
const rootElement = document.getElementById("root");
if (rootElement) createRoot(rootElement).render(<App />);

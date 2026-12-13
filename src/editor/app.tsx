import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { PAGE_SUFFIX } from "../core/project";
import { arrowKey, copySelection, cutSelection, paste, selectParent, setTool } from "./actions";
import { Canvas } from "./canvas";
import { commandFor, eventKey } from "./commands";
import { Inspector } from "./inspector";
import { LeftPanel } from "./layers";
import { CommandPalette, ContextMenu, ModalHost, Shortcuts, Toast } from "./menus";
import { Play, ProblemsPanel, Resizer, Toolbar, TopBar, ZoomControls } from "./panels";
import { externalCommentsChange, currentPage, externalPageChange, followHash, getState, loadProject, primarySelection, select, setState, useStore } from "./store";
import type { ServerMessage } from "../server/server";
import { isTyping } from "./ui";

function connect(): void {
	const socket = new WebSocket(`${location.origin.replace("http", "ws")}/ws`);
	socket.onmessage = (event) => {
		const message: ServerMessage = JSON.parse(event.data);
		if (message.type === "page") externalPageChange(message.name, message.text);
		if (message.type === "remove") externalPageChange(message.name, null);
		if (message.type === "comments") externalCommentsChange(message.name, message.text);
		if (message.type === "css") setState({ cssVersion: message.version, cssError: message.error });
	};
	socket.onclose = () => {
		setState({ status: "error", statusMessage: "The server stopped. Reconnecting…" });
		setTimeout(async () => {
			try {
				loadProject(await (await fetch("/api/project")).json());
				setState({ status: "saved", statusMessage: "" });
				connect();
			} catch {
				socket.onclose?.(new CloseEvent("close"));
			}
		}, 1000);
	};
}

function onKeyDown(event: KeyboardEvent): void {
	const state = getState();
	if (state.play) {
		if (event.key === "Escape") setState({ play: null });
		if (event.key === "Backspace") setState({ play: state.play.stack.length > 1 ? { stack: state.play.stack.slice(0, -1) } : null });
		return;
	}
	if (state.modal || state.palette) return;
	if (state.shortcuts) {
		if (event.key === "Escape") setState({ shortcuts: false });
		return;
	}
	if (isTyping() || (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]"))) return;
	if (event.key === "Escape") {
		event.preventDefault();
		if (state.menu) setState({ menu: null });
		else if (state.commentThread) setState({ commentThread: null });
		else if (state.showProblems) setState({ showProblems: false });
		else if (state.tool !== "move") setTool("move");
		else if (state.selected.length > 1) select(primarySelection(state));
		else selectParent();
		return;
	}
	if (event.key.startsWith("Arrow") && !event.metaKey && !event.ctrlKey && !event.altKey) {
		event.preventDefault();
		const step = event.shiftKey ? 10 : 1;
		const [dx, dy] = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[event.key] ?? [0, 0];
		arrowKey(dx * step, dy * step);
		return;
	}
	const found = commandFor(eventKey(event));
	if (!found) return;
	event.preventDefault();
	if (found.enabled && !found.enabled()) return;
	setState({ menu: null });
	found.run();
}

function onCopy(event: ClipboardEvent): void {
	if (isTyping() || getState().modal) return;
	const text = copySelection();
	if (text === null) return;
	event.clipboardData?.setData("text/plain", text);
	event.preventDefault();
}

function onCut(event: ClipboardEvent): void {
	if (isTyping() || getState().modal) return;
	onCopy(event);
	cutSelection();
}

function onPaste(event: ClipboardEvent): void {
	if (isTyping() || getState().modal) return;
	const text = event.clipboardData?.getData("text/plain");
	if (!text) return;
	event.preventDefault();
	paste(text);
}

function App() {
	const loaded = useStore((state) => state.root !== "");
	const cssError = useStore((state) => state.cssError);
	const pageName = useStore((state) => state.page);
	const prefs = useStore((state) => state.prefs);
	const parseError = useStore((state) => currentPage(state)?.error);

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

loadProject(await (await fetch("/api/project")).json());
connect();
const rootElement = document.getElementById("root");
if (rootElement) createRoot(rootElement).render(<App />);

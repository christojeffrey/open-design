/** Top bar, floating toolbar, problems, source panel, play mode and panel resizers. */
import { useEffect, useRef, useState } from "react";
import { nodeAt } from "../core/parse";
import { PAGE_SUFFIX, type Page, findFrame, renderFrameHtml } from "../core/project";
import { SYSTEM_PAGE } from "../core/tokens";
import { fitView, insertComponent, insertTarget, selectionBounds, setTool, startPlay, zoomBy, zoomTo } from "./actions";
import { keyLabel, command } from "./commands";
import { FrameView } from "./FrameView";
import { goToLine } from "./Layers";
import { commandItem, mainMenu } from "./Menus";
import { useProblems } from "./problems";
import { type Tool, DEFAULT_PREFS, currentPage, getState, primarySelection, setPrefs, setState, useStore } from "./store";
import { Icon, IconButton, type IconName, Popover, plural } from "./ui";


function folderName(root: string): string {
	return root.split("/").filter(Boolean).slice(-2).join(" / ");
}

export function TopBar() {
	const root = useStore((state) => state.root);
	const page = useStore((state) => state.page);
	const status = useStore((state) => state.status);
	const message = useStore((state) => state.statusMessage);
	const zoom = useStore((state) => state.views[state.page]?.zoom ?? 1);
	const project = useStore((state) => state.project);
	const problems = useProblems(project);
	const errors = problems?.filter((problem) => problem.level === "error").length ?? 0;
	const warnings = (problems?.length ?? 0) - errors;
	const showProblems = useStore((state) => state.showProblems);
	const showLeft = useStore((state) => state.prefs.showLeft);
	const showRight = useStore((state) => state.prefs.showRight);

	const openMenu = (event: React.MouseEvent, items = mainMenu()) => {
		const rect = event.currentTarget.getBoundingClientRect();
		setState({ menu: { x: rect.left, y: rect.bottom + 4, items } });
	};

	return (
		<header className="topbar">
			<IconButton icon="Menu" title="Main menu" onClick={(event) => openMenu(event)} />
			{!showLeft && <IconButton icon="PanelLeftOpen" title="Show the left panel (⌥⌘1)" onClick={() => setPrefs({ showLeft: true })} />}
			<div className="title">
				<span className="muted">{folderName(root)}</span>
				<span className="muted">/</span>
				<span className="page-title">{page}</span>
			</div>
			<span className="spacer" />
			<button type="button" className={`bar-btn${errors ? " bad" : warnings ? " warn" : ""}${showProblems ? " active" : ""}`} onClick={() => setState({ showProblems: !showProblems })} title="Problems (⇧⌘M)">
				<Icon name={errors ? "CircleX" : warnings ? "TriangleAlert" : "CircleCheck"} />
				{!problems ? "Checking" : errors ? plural(errors, "error") : warnings ? plural(warnings, "warning") : "No problems"}
			</button>
			<span className={`save ${status}`} title={message}>
				{status === "saving" ? "Saving…" : status === "error" ? "Not saved" : "Saved"}
			</span>
			<button type="button" className="bar-btn" onClick={startPlay} title="Play prototype (P)">
				<Icon name="Play" />
				Play
			</button>
			<button
				type="button"
				className="bar-btn zoom"
				title="Zoom"
				onClick={(event) =>
					openMenu(event, [
						commandItem("view.zoomIn"),
						commandItem("view.zoomOut"),
						commandItem("view.zoom100"),
						{ label: "Zoom to 50%", run: () => zoomTo(0.5) },
						{ label: "Zoom to 200%", run: () => zoomTo(2) },
						"separator",
						commandItem("view.fit"),
						commandItem("view.fitSelection"),
						"separator",
						commandItem("view.rulers"),
						commandItem("view.pixelGrid"),
						commandItem("view.layoutGrids"),
						commandItem("view.dotGrid"),
						commandItem("view.snap"),
						"separator",
						commandItem("view.source"),
					])
				}
			>
				{Math.round(zoom * 100)}%
				<Icon name="ChevronDown" size={12} />
			</button>
			{!showRight && <IconButton icon="PanelRightOpen" title="Show the right panel (⌥⌘2)" onClick={() => setPrefs({ showRight: true })} />}
		</header>
	);
}

const TOOLS: { tool: Tool; icon: IconName; id: string }[] = [
	{ tool: "move", icon: "MousePointer2", id: "tool.move" },
	{ tool: "hand", icon: "Hand", id: "tool.hand" },
	{ tool: "frame", icon: "Frame", id: "tool.frame" },
	{ tool: "section", icon: "SquareDashed", id: "tool.section" },
	{ tool: "rect", icon: "Square", id: "tool.rect" },
	{ tool: "text", icon: "Type", id: "tool.text" },
	{ tool: "comment", icon: "MessageCircle", id: "tool.comment" },
];

/** The floating toolbar at the bottom of the canvas. */
export function Toolbar() {
	const tool = useStore((state) => state.tool);
	const page = useStore((state) => state.page);
	const project = useStore((state) => state.project);
	const selected = useStore((state) => state.selected);
	const [anchor, setAnchor] = useState<DOMRect | null>(null);
	const [query, setQuery] = useState("");
	const system = page === SYSTEM_PAGE;
	const canInsert = selected.length === 1 && insertTarget() !== null;
	const names = [...project.components.keys()].sort().filter((name) => name.toLowerCase().includes(query.toLowerCase()));
	return (
		<div className="toolbar" role="toolbar" aria-label="Tools">
			{TOOLS.map((toolButton) => {
				const toolCommand = command(toolButton.id);
				const disabled = system && toolButton.tool !== "move" && toolButton.tool !== "hand" && toolButton.tool !== "comment";
				return (
					<button
						key={toolButton.tool}
						type="button"
						className={`tool-btn${tool === toolButton.tool ? " active" : ""}`}
						title={`${toolCommand.label} (${toolCommand.keys?.map(keyLabel).join(" or ")})`}
						aria-label={toolCommand.label}
						aria-pressed={tool === toolButton.tool}
						disabled={disabled}
						onClick={() => setTool(toolButton.tool)}
					>
						<Icon name={toolButton.icon} size={16} />
					</button>
				);
			})}
			<span className="tool-sep" />
			<button
				type="button"
				className="tool-btn"
				title={canInsert ? "Insert a component" : "Select a layer, then insert a component"}
				aria-label="Insert a component"
				disabled={system}
				onClick={(event) => {
					setQuery("");
					setAnchor(event.currentTarget.getBoundingClientRect());
				}}
			>
				<Icon name="Component" size={16} />
			</button>
			<button type="button" className="tool-btn" title="Search commands (⌘K)" aria-label="Search commands" onClick={() => setState({ palette: true })}>
				<Icon name="Command" size={16} />
			</button>
			{anchor && (
				<Popover anchor={new DOMRect(anchor.left, anchor.top - 330, anchor.width, 0)} onClose={() => setAnchor(null)} width={240}>
					<input className="input" autoFocus placeholder="Search components…" aria-label="Search components" value={query} onChange={(event) => setQuery(event.target.value)} />
					<div className="color-list">
						{!canInsert && <p className="hint">Select a frame or a layer first. You can also drag from Assets.</p>}
						{names.map((componentName) => (
							<button
								key={componentName}
								type="button"
								className="color-option"
								disabled={!canInsert}
								onClick={() => {
									insertComponent(componentName);
									setAnchor(null);
								}}
							>
								<Icon name="Component" size={12} className="comp" />
								{componentName}
							</button>
						))}
						{names.length === 0 && <p className="hint">No component matches “{query}”.</p>}
					</div>
				</Popover>
			)}
		</div>
	);
}

export function ProblemsPanel() {
	const show = useStore((state) => state.showProblems);
	const project = useStore((state) => state.project);
	const problems = useProblems(project);
	if (!show) return null;
	if (!problems) return <div className="problems"><p className="hint pad">Checking…</p></div>;
	return (
		<div className="problems">
			<div className="problems-head">
				<span>Problems</span>
				<span className="spacer" />
				<IconButton icon="X" title="Close" onClick={() => setState({ showProblems: false })} />
			</div>
			{problems.length === 0 && <p className="hint pad">No problems. `bun run check` reports the same list.</p>}
			{problems.map((pageProblem, index) => (
				<button key={index} type="button" className={`problem ${pageProblem.level}`} onClick={() => goToLine(pageProblem.page, pageProblem.line)}>
					<Icon name={pageProblem.level === "error" ? "CircleX" : "TriangleAlert"} size={12} />
					<span className="mono">
						{pageProblem.page}
						{PAGE_SUFFIX}:{pageProblem.line}
					</span>
					<span>{pageProblem.message}</span>
				</button>
			))}
		</div>
	);
}

/** A drag handle that changes one panel size. */
export function Resizer({ prefKey, axis, invert, min, max }: { prefKey: "leftWidth" | "rightWidth" | "sourceHeight"; axis: "x" | "y"; invert?: boolean; min: number; max: number }) {
	const start = useRef<{ at: number; value: number } | null>(null);
	return (
		<div
			className={`resizer ${axis}`}
			onPointerDown={(event) => {
				event.currentTarget.setPointerCapture(event.pointerId);
				start.current = { at: axis === "x" ? event.clientX : event.clientY, value: getState().prefs[prefKey] };
			}}
			onPointerMove={(event) => {
				if (!start.current) return;
				const delta = (axis === "x" ? event.clientX : event.clientY) - start.current.at;
				const value = Math.round(Math.min(max, Math.max(min, start.current.value + (invert ? -delta : delta))));
				setPrefs({ [prefKey]: value });
			}}
			onPointerUp={() => {
				start.current = null;
			}}
			onDoubleClick={() => setPrefs({ [prefKey]: DEFAULT_PREFS[prefKey] })}
		/>
	);
}

const SOURCE_LINE_HEIGHT = 18;
const LINE_OVERSCAN = 20;

export function SourcePanel() {
	const page = useStore(currentPage);
	const selection = useStore(primarySelection);
	const open = useStore((state) => state.prefs.showSource);
	const height = useStore((state) => state.prefs.sourceHeight);
	const node = page?.designTree && selection ? nodeAt(page.designTree, selection) : undefined;
	const from = node?.line ?? 0;
	const to = node?.endLine ?? 0;

	if (!page) return null;
	const { error } = page;
	const lines = page.text.split("\n");
	return (
		<div className={`source${open ? "" : " closed"}`} style={open ? { height } : undefined}>
			{open && <Resizer prefKey="sourceHeight" axis="y" invert min={80} max={600} />}
			<div className="source-head">
				<button type="button" className="source-toggle" onClick={() => setPrefs({ showSource: !open })} title="Source (⌘J)">
					<Icon name={open ? "ChevronDown" : "ChevronUp"} size={12} />
					<Icon name="Code" size={12} />
					<span className="mono">
						{page.name}
						{PAGE_SUFFIX}
						{node ? `:${from}` : ""}
					</span>
				</button>
				{error && (
					<button
						type="button"
						className="parse-error"
						onClick={() => {
							setPrefs({ showSource: true });
							requestAnimationFrame(() => {
								const body = document.querySelector(".source-body");
								if (body) body.scrollTop = (error.line - 1) * SOURCE_LINE_HEIGHT - body.clientHeight / 2;
							});
						}}
					>
						<Icon name="CircleX" size={12} />
						Line {error.line}: {error.message}. The canvas shows the last good version.
					</button>
				)}
				<span className="spacer" />
				{open && <span className="muted">{plural(lines.length, "line")} · edits here come from the file; edit it in any editor</span>}
			</div>
			{open && <SourceLines page={page} lines={lines} from={from} to={to} height={height} />}
		</div>
	);
}

/** A page file has thousands of lines, and rendering them all takes half a second on each edit. */
function SourceLines({ page, lines, from, to, height }: { page: Page; lines: string[]; from: number; to: number; height: number }) {
	const ref = useRef<HTMLDivElement>(null);
	const [scrollTop, setScrollTop] = useState(0);
	const firstIndex = Math.max(0, Math.floor(scrollTop / SOURCE_LINE_HEIGHT) - LINE_OVERSCAN);
	const endIndex = Math.min(lines.length, Math.ceil((scrollTop + height) / SOURCE_LINE_HEIGHT) + LINE_OVERSCAN);

	useEffect(() => {
		const body = ref.current;
		if (!body || !from) return;
		const top = (from - 1) * SOURCE_LINE_HEIGHT;
		if (top < body.scrollTop) body.scrollTop = top;
		else if (top + SOURCE_LINE_HEIGHT > body.scrollTop + body.clientHeight) body.scrollTop = top + SOURCE_LINE_HEIGHT - body.clientHeight;
	}, [from, page.name]);

	return (
		<div className="source-body" ref={ref} onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}>
			<div style={{ height: firstIndex * SOURCE_LINE_HEIGHT }} />
			{lines.slice(firstIndex, endIndex).map((line, offset) => {
				const lineNumber = firstIndex + offset + 1;
				const on = lineNumber >= from && lineNumber <= to;
				const bad = page.error?.line === lineNumber;
				return (
					<div key={lineNumber} data-line={lineNumber} className={`src-line${on ? " on" : ""}${bad ? " bad" : ""}`} style={{ height: SOURCE_LINE_HEIGHT }} onClick={() => goToLine(page.name, lineNumber)}>
						<span className="ln">{lineNumber}</span>
						<span className="code">{line || " "}</span>
					</div>
				);
			})}
			<div style={{ height: (lines.length - endIndex) * SOURCE_LINE_HEIGHT }} />
		</div>
	);
}

export function Play() {
	const play = useStore((state) => state.play);
	const project = useStore((state) => state.project);
	const cssVersion = useStore((state) => state.cssVersion);
	const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
	const [hints, setHints] = useState(false);
	useEffect(() => {
		const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
		window.addEventListener("resize", onResize);
		return () => window.removeEventListener("resize", onResize);
	}, []);
	if (!play) return null;
	const key = play.stack[play.stack.length - 1];
	const frame = findFrame(project, key);
	const back = () => setState({ play: play.stack.length > 1 ? { stack: play.stack.slice(0, -1) } : null });
	const close = () => setState({ play: null });
	const allFrames = project.pages.flatMap((page) => page.frames);
	const scale = frame ? Math.min(1, (size.w - 80) / frame.w, (size.h - 120) / frame.h) : 1;
	return (
		<div className="play">
			<div className="play-bar">
				<button type="button" onClick={back} disabled={play.stack.length < 2}>
					<Icon name="ArrowLeft" /> Back
				</button>
				<select value={key} onChange={(event) => setState({ play: { stack: [...play.stack, event.target.value] } })} aria-label="Frame">
					{allFrames.map((frame) => (
						<option key={`${frame.page}#${frame.id}`} value={`${frame.page}#${frame.id}`}>
							{frame.page} › {frame.name}
						</option>
					))}
				</select>
				<label className="check dark">
					<input type="checkbox" checked={hints} onChange={(event) => setHints(event.target.checked)} />
					Show links
				</label>
				<span className="spacer" />
				<span className="muted">{frame ? `${frame.w} × ${frame.h} · ${Math.round(scale * 100)}%` : ""}</span>
				<button type="button" onClick={close}>
					<Icon name="X" /> Close
				</button>
			</div>
			{frame ? (
				<div className="play-stage" style={{ width: frame.w * scale, height: frame.h * scale }}>
					<div style={{ transform: `scale(${scale})`, transformOrigin: "0 0", width: frame.w, height: frame.h }}>
						<FrameView
							key={`${key}${hints}`}
							html={renderFrameHtml(project, frame)}
							cssVersion={cssVersion}
							width={frame.w}
							height={frame.h}
							interactive
							onReady={(designTree) => {
								if (hints) for (const el of designTree.querySelectorAll<HTMLElement>("[data-goto]")) el.style.outline = "2px solid rgb(13 153 255 / 0.6)";
							}}
							onClick={(event, designTree) => {
								const view = designTree.defaultView;
								const link = view && event.target instanceof view.Element ? event.target.closest("[data-goto]") : null;
								if (link) {
									const target = link.getAttribute("data-goto");
									const stack = getState().play?.stack;
									if (target && stack && findFrame(getState().project, target)) setState({ play: { stack: [...stack, target] } });
									return;
								}
								for (const el of designTree.querySelectorAll<HTMLElement>("[data-goto]")) {
									el.style.outline = "2px solid rgb(13 153 255 / 0.8)";
									el.style.outlineOffset = "2px";
									setTimeout(() => {
										el.style.outline = hints ? "2px solid rgb(13 153 255 / 0.6)" : "";
										el.style.outlineOffset = "";
									}, 500);
								}
							}}
						/>
					</div>
				</div>
			) : (
				<div className="muted pad">No frame {key}</div>
			)}
			<div className="play-help muted">Click a linked layer to follow it. Backspace goes back, Esc closes.</div>
		</div>
	);
}

/** Zoom buttons at the bottom right of the canvas. */
export function ZoomControls() {
	const hasSelection = useStore((state) => state.selected.length > 0);
	return (
		<div className="zoom-controls">
			<IconButton icon="Minus" title="Zoom out (⌘-)" onClick={() => zoomBy(0.5)} />
			<IconButton icon="Plus" title="Zoom in (⌘=)" onClick={() => zoomBy(2)} />
			<IconButton icon="Maximize" title="Zoom to fit (⇧1)" onClick={() => fitView()} />
			<IconButton icon="Focus" title="Zoom to selection (⇧2)" disabled={!hasSelection} onClick={() => fitView(selectionBounds())} />
		</div>
	);
}

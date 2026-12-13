/** Top bar, floating toolbar, problems, play mode and panel resizers. */
import { getDefaultStore, useAtomValue } from "jotai";
import { useEffect, useRef, useState } from "react";
import { type ElementNode, type Path, childPath, elements } from "../core/parse";
import { PAGE_SUFFIX, findFrame, renderFrameHtml } from "../core/project";
import { SYSTEM_PAGE } from "../core/tokens";
import { fitView, insertComponent, insertTarget, selectionBounds, startPlay, zoomBy, zoomTo } from "./actions";
import { keyLabel, command } from "./commands";
import { FrameView } from "./frame-view";
import { commandItem, mainMenu } from "./menus";
import { useProblems } from "./problems";
import { DEFAULT_PREFS, prefsAtom, setPrefs } from "./prefs.atoms";
import { cssVersionAtom, pageNameAtom, pagesAtom, projectAtom, rootAtom, saveStateAtom, select, selectedAtom, viewAtom } from "./project.atoms";
import { type Tool, menuAtom, paletteOpenAtom, playStackAtom, problemsOpenAtom, setTool, toolAtom } from "./ui.atoms";
import { Icon, IconButton, type IconName, Popover, plural } from "./ui";


function folderName(root: string): string {
	return root.split("/").filter(Boolean).slice(-2).join(" / ");
}

export function TopBar() {
	const root = useAtomValue(rootAtom);
	const page = useAtomValue(pageNameAtom);
	const { status, message } = useAtomValue(saveStateAtom);
	const zoom = useAtomValue(viewAtom)?.zoom ?? 1;
	const project = useAtomValue(projectAtom);
	const problems = useProblems(project);
	const errors = problems?.filter((problem) => problem.level === "error").length ?? 0;
	const warnings = (problems?.length ?? 0) - errors;
	const showProblems = useAtomValue(problemsOpenAtom);
	const { showLeft, showRight } = useAtomValue(prefsAtom);

	const openMenu = (event: React.MouseEvent, items = mainMenu()) => {
		const rect = event.currentTarget.getBoundingClientRect();
		getDefaultStore().set(menuAtom, { x: rect.left, y: rect.bottom + 4, items });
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
			<button type="button" className={`bar-btn${errors ? " bad" : warnings ? " warn" : ""}${showProblems ? " active" : ""}`} onClick={() => getDefaultStore().set(problemsOpenAtom, !showProblems)} title="Problems (⇧⌘M)">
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
	const tool = useAtomValue(toolAtom);
	const page = useAtomValue(pageNameAtom);
	const project = useAtomValue(projectAtom);
	const selected = useAtomValue(selectedAtom);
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
			<button type="button" className="tool-btn" title="Search commands (⌘K)" aria-label="Search commands" onClick={() => getDefaultStore().set(paletteOpenAtom, true)}>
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
	const show = useAtomValue(problemsOpenAtom);
	const project = useAtomValue(projectAtom);
	const problems = useProblems(project);
	if (!show) return null;
	if (!problems) return <div className="problems"><p className="hint pad">Checking…</p></div>;
	return (
		<div className="problems">
			<div className="problems-head">
				<span>Problems</span>
				<span className="spacer" />
				<IconButton icon="X" title="Close" onClick={() => getDefaultStore().set(problemsOpenAtom, false)} />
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

/** Selects the deepest layer that holds a line of a page. */
function goToLine(pageName: string, line: number): void {
	const page = getDefaultStore().get(pagesAtom).find((page) => page.name === pageName);
	let best: Path | null = null;
	if (page?.designTree) {
		const visit = (nodes: ElementNode[], base: Path | null) =>
			nodes.forEach((node, index) => {
				const path = childPath(base, index);
				if (node.line <= line && node.endLine >= line) {
					best = path;
					visit(elements(node.children), path);
				}
			});
		visit(elements(page.designTree.children), null);
	}
	select(best, pageName);
}

/** A drag handle that changes one panel size. */
export function Resizer({ prefKey, invert, min, max }: { prefKey: "leftWidth" | "rightWidth"; invert?: boolean; min: number; max: number }) {
	const start = useRef<{ at: number; value: number } | null>(null);
	return (
		<div
			className="resizer"
			onPointerDown={(event) => {
				event.currentTarget.setPointerCapture(event.pointerId);
				start.current = { at: event.clientX, value: getDefaultStore().get(prefsAtom)[prefKey] };
			}}
			onPointerMove={(event) => {
				if (!start.current) return;
				const delta = event.clientX - start.current.at;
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

export function Play() {
	const stack = useAtomValue(playStackAtom);
	const project = useAtomValue(projectAtom);
	const cssVersion = useAtomValue(cssVersionAtom);
	const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
	const [hints, setHints] = useState(false);
	useEffect(() => {
		const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
		window.addEventListener("resize", onResize);
		return () => window.removeEventListener("resize", onResize);
	}, []);
	if (!stack) return null;
	const key = stack[stack.length - 1];
	const frame = findFrame(project, key);
	const setStack = (next: string[] | null) => getDefaultStore().set(playStackAtom, next);
	const back = () => setStack(stack.length > 1 ? stack.slice(0, -1) : null);
	const close = () => setStack(null);
	const allFrames = project.pages.flatMap((page) => page.frames);
	const scale = frame ? Math.min(1, (size.w - 80) / frame.w, (size.h - 120) / frame.h) : 1;
	return (
		<div className="play">
			<div className="play-bar">
				<button type="button" onClick={back} disabled={stack.length < 2}>
					<Icon name="ArrowLeft" /> Back
				</button>
				<select value={key} onChange={(event) => setStack([...stack, event.target.value])} aria-label="Frame">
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
							onReady={(frameDocument) => {
								if (hints) for (const element of frameDocument.querySelectorAll<HTMLElement>("[data-goto]")) element.style.outline = "2px solid rgb(13 153 255 / 0.6)";
							}}
							onClick={(event, frameDocument) => {
								const view = frameDocument.defaultView;
								const link = view && event.target instanceof view.Element ? event.target.closest("[data-goto]") : null;
								if (link) {
									const target = link.getAttribute("data-goto");
									if (target && findFrame(project, target)) setStack([...stack, target]);
									return;
								}
								for (const element of frameDocument.querySelectorAll<HTMLElement>("[data-goto]")) {
									element.style.outline = "2px solid rgb(13 153 255 / 0.8)";
									element.style.outlineOffset = "2px";
									setTimeout(() => {
										element.style.outline = hints ? "2px solid rgb(13 153 255 / 0.6)" : "";
										element.style.outlineOffset = "";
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
	const hasSelection = useAtomValue(selectedAtom).length > 0;
	return (
		<div className="zoom-controls">
			<IconButton icon="Minus" title="Zoom out (⌘-)" onClick={() => zoomBy(0.5)} />
			<IconButton icon="Plus" title="Zoom in (⌘=)" onClick={() => zoomBy(2)} />
			<IconButton icon="Maximize" title="Zoom to fit (⇧1)" onClick={() => fitView()} />
			<IconButton icon="Focus" title="Zoom to selection (⇧2)" disabled={!hasSelection} onClick={() => fitView(selectionBounds())} />
		</div>
	);
}

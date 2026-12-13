import { getDefaultStore, useAtomValue } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { writeProperty } from "../core/classes";
import { nodeClasses, duplicateNode, moveNode, setAttributes, setClasses } from "../core/edit";
import { type ElementNode, type Path, stringAttribute, elements, isComponentTag, parentPath, elementText, isWithin } from "../core/parse";
import { SYSTEM_PAGE } from "../core/tokens";
import { TEMPLATES, addFrame, addSection, fitView, insertComponent, insertMarkup, isPositioned, pageNode, nodePosition } from "./actions";
import { type Rect, containsPoint, elementFor, hitNode, overlaps, setBoxes, worldRect } from "./boxes";
import { type Drop, insertTargetAt, reorderDrop } from "./canvas/drop-target";
import { FrameLayer } from "./canvas/frame-layer";
import { FrameWorld } from "./canvas/frame-world";
import { NameInput, useInlineEditor } from "./canvas/inline-edit";
import { useHeldKeys, useWheelNavigation } from "./canvas/input";
import { type Measure, measureLines } from "./canvas/measure";
import { CanvasLabels, Distances, LayoutGrids, SnapGuides, box } from "./canvas/overlays";
import { deeperPath, pickPath } from "./canvas/picking";
import { EDGES, type Edge, movingLines, resizeRect, snapEdge } from "./canvas/resize";
import { NO_SNAP, type Guide, type Snap, snapRect } from "./canvas/snap";
import { COMMENT_CURSOR, CommentLayer, startCommentAt } from "./comments";
import { type Item, bounds, layoutPage } from "./layout";
import { canvasMenu } from "./menus";
import { TextEditor, isStyledElement } from "./canvas/text-editor";
import { Rulers } from "./rulers";
import { edit } from "./page-edits";
import { prefsAtom } from "./prefs.atoms";
import { cssVersionAtom, currentPageAtom, makePrimary, pageNameAtom, primarySelectionAtom, projectAtom, select, selectedPathsAtom, toggleSelect, viewAtom, viewsAtom } from "./project.atoms";
import { textEditRequestAtom, hoverAtom, layoutVersionAtom, menuAtom, setTool, toast, toolAtom } from "./ui.atoms";
import { eventElement } from "./ui";

type Start = { path: Path; x: number; y: number };

type Drag =
	| { kind: "pan"; pressX: number; pressY: number; viewX: number; viewY: number }
	| { kind: "marquee"; worldX: number; worldY: number; pressX: number; pressY: number; base: Path[] }
	| { kind: "move"; starts: Start[]; rect: Rect; pressX: number; pressY: number; moved: boolean; duplicate: boolean }
	| { kind: "reorder"; path: Path; pressX: number; pressY: number; active: boolean }
	| { kind: "resize"; path: Path; edge: Edge; pressX: number; pressY: number; rect: Rect; frame: boolean; origin: { x: number; y: number } }
	| { kind: "create"; worldX: number; worldY: number; pressX: number; pressY: number; moved: boolean };

const MIN_DRAG = 3;
const SNAP_PX = 6;

export function Canvas() {
	const page = useAtomValue(currentPageAtom);
	const project = useAtomValue(projectAtom);
	const cssVersion = useAtomValue(cssVersionAtom);
	const selection = useAtomValue(primarySelectionAtom);
	const selected = useAtomValue(selectedPathsAtom);
	const hover = useAtomValue(hoverAtom);
	const view = useAtomValue(viewAtom);
	const pageName = useAtomValue(pageNameAtom);
	const tool = useAtomValue(toolAtom);
	const prefs = useAtomValue(prefsAtom);
	const textEditRequestPath = useAtomValue(textEditRequestAtom);
	// The outlines measure the frames, so the canvas renders again when a frame has drawn.
	const layoutVersion = useAtomValue(layoutVersionAtom);
	const inlineEditor = useInlineEditor(page, layoutVersion);
	const { editing, setEditing } = inlineEditor;

	const canvasRef = useRef<HTMLDivElement>(null);
	const [size, setSize] = useState({ w: 0, h: 0 });
	const [sizes, setSizes] = useState(new Map<string, { w: number; h: number }>());
	const [drag, setDrag] = useState<Drag | null>(null);
	const [offset, setOffset] = useState<{ paths: Path[]; dx: number; dy: number } | null>(null);
	const [resize, setResize] = useState<{ path: Path; rect: Rect } | null>(null);
	const [marquee, setMarquee] = useState<Rect | null>(null);
	const [createRect, setCreateRect] = useState<Rect | null>(null);
	const [guides, setGuides] = useState<Guide[]>([]);
	const [drop, setDrop] = useState<Drop | null>(null);
	const [frameWorld, setFrameWorld] = useState<HTMLElement | null>(null);
	const { space, alt } = useHeldKeys();

	const { items, sections } = useMemo(() => layoutPage(page, project, sizes), [page, project, sizes]);

	const moved = useCallback((root: string) => (offset?.paths.some((path) => isWithin(root, path)) ? offset : null), [offset]);
	const pinnedRoots = useMemo(() => {
		const pinnedPaths = textEditRequestPath ? [...selected, textEditRequestPath] : selected;
		const pinnedItems = items.filter((item) => pinnedPaths.some((path) => isWithin(path, item.root) || item.members?.includes(path)));
		return new Set(pinnedItems.map((item) => item.root));
	}, [items, selected, textEditRequestPath]);
	const measureFrame = useCallback((root: string, width: number, height: number) => {
		setSizes((current) => {
			const size = current.get(root);
			return size && size.w === width && size.h === height ? current : new Map(current).set(root, { w: width, h: height });
		});
	}, []);
	setBoxes(
		items.map((item) => {
			const moveOffset = moved(item.root);
			return { root: item.root, members: item.members, x: item.x + (moveOffset?.dx ?? 0), y: item.y + (moveOffset?.dy ?? 0), w: item.w, h: item.h };
		}),
	);

	useEffect(() => {
		const element = canvasRef.current;
		if (!element) return;
		const observer = new ResizeObserver(() => setSize({ w: element.clientWidth, h: element.clientHeight }));
		observer.observe(element);
		return () => observer.disconnect();
	}, []);

	// Fit the page when it is first shown, and again on a resize until the user moves the view.
	const autoFit = useRef(new Set<string>());
	useEffect(() => {
		if (items.length === 0 || size.w === 0) return;
		if (!getDefaultStore().get(viewsAtom)[pageName]) autoFit.current.add(pageName);
		if (autoFit.current.has(pageName)) fitView();
	}, [items.length > 0, pageName, size.w, size.h]);

	const currentView = view ?? { x: 0, y: 0, zoom: 0.25 };

	const toWorld = useCallback(
		(clientX: number, clientY: number) => {
			const canvasRect = canvasRef.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
			return { x: (clientX - canvasRect.left - currentView.x) / currentView.zoom, y: (clientY - canvasRect.top - currentView.y) / currentView.zoom };
		},
		[currentView.x, currentView.y, currentView.zoom],
	);

	const setView = (next: { x: number; y: number; zoom: number }) => {
		autoFit.current.delete(pageName);
		getDefaultStore().set(viewAtom, next);
	};

	useWheelNavigation(canvasRef, currentView, setView);

	const findItem = (path: Path): Item | undefined => items.find((item) => item.root === path);

	/** Snaps a rectangle to the frames and sections that do not move with it, when snapping is on. */
	const snapToTargets = (rect: Rect, moving: Path[], lines: { x: number[]; y: number[] }): Snap => {
		if (!prefs.snap) return NO_SNAP;
		const related = (root: string) => moving.some((path) => isWithin(root, path) || isWithin(path, root));
		const targets = [...items.filter((item) => !related(item.root)), ...sections.filter((sectionBox) => !related(sectionBox.path))];
		return snapRect(rect, targets, lines, SNAP_PX / currentView.zoom);
	};

	// ── Hit helpers ─────────────────────────────────────────────
	const sectionAt = (x: number, y: number) => [...sections].reverse().find((sectionBox) => containsPoint(sectionBox, x, y));

	/** The container under a point that takes new layers, with the index for that point. */
	const insertTargetAtPoint = (x: number, y: number) => {
		const hit = hitNode(x, y);
		if (!hit || findItem(hit.box.root)?.kind !== "frame") return null;
		return insertTargetAt(page, hit.path, { x, y });
	};

	const startMove = (event: React.PointerEvent, paths: Path[]) => {
		const positioned = paths.flatMap((path) => {
			const node = pageNode(path, page);
			return node && isPositioned(node) ? [{ path, node }] : [];
		});
		const rect = bounds(positioned.map(({ path }) => sections.find((section) => section.path === path) ?? worldRect(path)).filter((rect): rect is Rect => !!rect));
		if (!rect) return;
		const starts = positioned.map(({ path, node }) => ({ path, ...nodePosition(path, node) }));
		setDrag({ kind: "move", starts, rect, pressX: event.clientX, pressY: event.clientY, moved: false, duplicate: event.altKey });
	};

	const clickSelect = (event: React.PointerEvent | React.MouseEvent, path: Path): Path[] => {
		if (event.shiftKey) toggleSelect(path);
		else if (!getDefaultStore().get(selectedPathsAtom).includes(path)) select(path);
		else makePrimary(path);
		return getDefaultStore().get(selectedPathsAtom);
	};

	const hoverPathAt = (event: React.MouseEvent, x: number, y: number): Path | null => {
		const label = eventElement(event.target)?.closest("[data-label]")?.getAttribute("data-label");
		if (label) return label;
		const hit = hitNode(x, y);
		if (hit) return findItem(hit.box.root)?.kind === "board" ? hit.path : pickPath(hit.path, hit.box.root, event.metaKey || event.ctrlKey);
		return sectionAt(x, y)?.path ?? null;
	};

	const onPointerDown = (event: React.PointerEvent) => {
		if (editing || event.button === 2) return;
		const target = eventElement(event.target);
		if (!target || target.closest(".inline-edit")) return;
		// An inspector field saves on blur, and it must save to the layer that is selected before this press selects another.
		if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
		canvasRef.current?.setPointerCapture(event.pointerId);
		getDefaultStore().set(menuAtom, null);
		const worldPoint = toWorld(event.clientX, event.clientY);
		if (event.button === 1 || space || tool === "hand") {
			setDrag({ kind: "pan", pressX: event.clientX, pressY: event.clientY, viewX: currentView.x, viewY: currentView.y });
			return;
		}
		if (tool === "comment") {
			// The default action of this press takes the focus from the text box that the comment opens.
			event.preventDefault();
			startCommentAt(worldPoint, items);
			return;
		}
		if (tool !== "move") {
			setDrag({ kind: "create", worldX: worldPoint.x, worldY: worldPoint.y, pressX: event.clientX, pressY: event.clientY, moved: false });
			return;
		}
		const handleName = target.closest("[data-handle]")?.getAttribute("data-handle");
		const handle = EDGES.find((edge) => edge === handleName);
		const node = pageNode(selection, page);
		if (handle && selection && node) {
			const rect = worldRect(selection);
			if (rect) {
				setDrag({ kind: "resize", path: selection, edge: handle, pressX: event.clientX, pressY: event.clientY, rect, frame: node.tag === "Frame", origin: nodePosition(selection, node) });
				return;
			}
		}
		const label = target.closest("[data-label]")?.getAttribute("data-label");
		if (label) {
			const paths = clickSelect(event, label);
			if (!event.shiftKey) startMove(event, paths);
			return;
		}
		const hit = hitNode(worldPoint.x, worldPoint.y);
		if (!hit) {
			const section = sectionAt(worldPoint.x, worldPoint.y);
			if (section) {
				const paths = clickSelect(event, section.path);
				if (!event.shiftKey) startMove(event, paths);
				return;
			}
			if (!event.shiftKey) select(null);
			setDrag({ kind: "marquee", worldX: worldPoint.x, worldY: worldPoint.y, pressX: event.clientX, pressY: event.clientY, base: event.shiftKey ? getDefaultStore().get(selectedPathsAtom) : [] });
			return;
		}
		if (findItem(hit.box.root)?.kind === "board") {
			clickSelect(event, hit.path);
			return;
		}
		const path = pickPath(hit.path, hit.box.root, event.metaKey || event.ctrlKey);
		const paths = clickSelect(event, path);
		if (event.shiftKey) return;
		if (isPositioned(pageNode(path, page))) startMove(event, paths);
		else setDrag({ kind: "reorder", path, pressX: event.clientX, pressY: event.clientY, active: false });
	};

	const onPointerMove = (event: React.PointerEvent) => {
		const worldPoint = toWorld(event.clientX, event.clientY);
		if (!drag) {
			if (editing) return;
			const next = tool === "move" ? hoverPathAt(event, worldPoint.x, worldPoint.y) : null;
			const store = getDefaultStore();
			if (next !== store.get(hoverAtom)) store.set(hoverAtom, next);
			return;
		}
		const dx = event.clientX - drag.pressX;
		const dy = event.clientY - drag.pressY;
		const far = Math.abs(dx) > MIN_DRAG || Math.abs(dy) > MIN_DRAG;
		if (drag.kind === "pan") {
			setView({ zoom: currentView.zoom, x: drag.viewX + dx, y: drag.viewY + dy });
		} else if (drag.kind === "marquee") {
			const rect = { x: Math.min(drag.worldX, worldPoint.x), y: Math.min(drag.worldY, worldPoint.y), w: Math.abs(worldPoint.x - drag.worldX), h: Math.abs(worldPoint.y - drag.worldY) };
			setMarquee(rect);
			const hits = items.filter((item) => item.kind !== "board" && overlaps(item, rect)).map((item) => item.root);
			const next = [...drag.base, ...hits.filter((hitPath) => !drag.base.includes(hitPath))];
			const store = getDefaultStore();
			if (next.join() !== store.get(selectedPathsAtom).join()) store.set(selectedPathsAtom, next);
		} else if (drag.kind === "move") {
			if (!far && !drag.moved) return;
			if (!drag.moved) setDrag({ ...drag, moved: true });
			let moveX = dx / currentView.zoom;
			let moveY = dy / currentView.zoom;
			if (event.shiftKey) {
				if (Math.abs(moveX) > Math.abs(moveY)) moveY = 0;
				else moveX = 0;
			}
			const movedRect = { ...drag.rect, x: drag.rect.x + moveX, y: drag.rect.y + moveY };
			const snap = event.metaKey
				? { dx: 0, dy: 0, guides: [] }
				: snapToTargets(movedRect, drag.starts.map((start) => start.path), { x: event.shiftKey && moveX === 0 ? [] : [movedRect.x, movedRect.x + movedRect.w / 2, movedRect.x + movedRect.w], y: event.shiftKey && moveY === 0 ? [] : [movedRect.y, movedRect.y + movedRect.h / 2, movedRect.y + movedRect.h] });
			setGuides(snap.guides);
			setOffset({ paths: drag.starts.map((start) => start.path), dx: Math.round(moveX + snap.dx), dy: Math.round(moveY + snap.dy) });
		} else if (drag.kind === "reorder") {
			if (!far && !drag.active) return;
			if (!drag.active) setDrag({ ...drag, active: true });
			setDrop(reorderDrop(page, drag.path, worldPoint, 2 / currentView.zoom));
		} else if (drag.kind === "resize") {
			const distance = { x: dx / currentView.zoom, y: dy / currentView.zoom };
			const resized = resizeRect(drag.rect, drag.edge, distance, event.shiftKey);
			const lines = movingLines(resized, drag.edge);
			const snap = drag.frame && !event.metaKey ? snapToTargets(resized, [drag.path], lines) : NO_SNAP;
			const rect = snapEdge(resized, drag.edge, snap);
			setGuides(snap.guides);
			setResize({ path: drag.path, rect });
		} else if (drag.kind === "create") {
			if (!far && !drag.moved) return;
			if (!drag.moved) setDrag({ ...drag, moved: true });
			let x2 = worldPoint.x;
			let y2 = worldPoint.y;
			if (event.shiftKey) {
				const side = Math.max(Math.abs(x2 - drag.worldX), Math.abs(y2 - drag.worldY));
				x2 = drag.worldX + Math.sign(x2 - drag.worldX || 1) * side;
				y2 = drag.worldY + Math.sign(y2 - drag.worldY || 1) * side;
			}
			const snap = tool === "frame" || tool === "section" ? snapToTargets({ x: x2, y: y2, w: 0, h: 0 }, [], { x: [x2], y: [y2] }) : NO_SNAP;
			x2 += snap.dx;
			y2 += snap.dy;
			setGuides(snap.guides);
			setCreateRect({
				x: Math.round(Math.min(drag.worldX, x2)),
				y: Math.round(Math.min(drag.worldY, y2)),
				w: Math.round(Math.abs(x2 - drag.worldX)),
				h: Math.round(Math.abs(y2 - drag.worldY)),
			});
		}
	};

	const finishCreate = (createDrag: Extract<Drag, { kind: "create" }>) => {
		const rect = createDrag.moved && createRect && createRect.w > 2 && createRect.h > 2 ? createRect : null;
		const container = insertTargetAtPoint(createDrag.worldX, createDrag.worldY);
		if (tool === "frame") {
			if (container) insertMarkup(TEMPLATES.frame(rect?.w, rect?.h), container);
			else addFrame(rect ? { w: rect.w, h: rect.h } : { w: 1440, h: 900 }, rect ? { x: rect.x, y: rect.y } : { x: Math.round(createDrag.worldX), y: Math.round(createDrag.worldY) });
		} else if (tool === "section") {
			addSection({ x: rect?.x ?? createDrag.worldX, y: rect?.y ?? createDrag.worldY });
		} else if (!container) {
			toast(`Draw the ${tool === "text" ? "text" : "rectangle"} inside a frame`, "error");
		} else if (tool === "rect") {
			insertMarkup(TEMPLATES.rect(rect?.w, rect?.h), container);
		} else if (tool === "text") {
			insertMarkup(TEMPLATES.text(), container, { editText: true });
		}
		setTool("move");
	};

	const onPointerUp = () => {
		if (drag?.kind === "move" && drag.moved && offset) {
			const { dx, dy } = offset;
			if (drag.duplicate && drag.starts.length === 1) {
				const start = drag.starts[0];
				edit((text) => {
					const copy = duplicateNode(text, start.path);
					return { source: setAttributes(copy.source, copy.path, { x: start.x + dx, y: start.y + dy }), path: copy.path };
				});
			} else {
				edit((text) => {
					let next = text;
					for (const start of drag.starts) next = setAttributes(next, start.path, { x: start.x + dx, y: start.y + dy });
					return next;
				});
			}
		} else if (drag?.kind === "reorder" && drag.active && drop) {
			edit((text) => moveNode(text, drag.path, drop.parent, drop.index));
		} else if (drag?.kind === "resize" && resize) {
			const { w: resizedWidth, h: resizedHeight } = resize.rect;
			if (drag.frame) {
				edit((text) => setAttributes(text, drag.path, { w: resizedWidth, h: resizedHeight, x: drag.origin.x + resize.rect.x - drag.rect.x, y: drag.origin.y + resize.rect.y - drag.rect.y }));
			} else {
				const node = pageNode(drag.path, page);
				if (node) {
					let classes = nodeClasses(node);
					if (/[ew]/.test(drag.edge)) classes = writeProperty(classes, "width", `w-[${resizedWidth}px]`);
					if (/[ns]/.test(drag.edge)) classes = writeProperty(classes, "height", `h-[${resizedHeight}px]`);
					edit((text) => setClasses(text, drag.path, classes));
				}
			}
		} else if (drag?.kind === "create") {
			finishCreate(drag);
		}
		setDrag(null);
		setOffset(null);
		setDrop(null);
		setResize(null);
		setMarquee(null);
		setCreateRect(null);
		setGuides([]);
	};

	const onDoubleClick = (event: React.MouseEvent) => {
		if (tool !== "move") return;
		// The pointer capture of the press makes the canvas the target of a double-click.
		const label = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-label]")?.getAttribute("data-label");
		if (label) {
			const node = pageNode(label, page);
			if (node && node.tag !== "Component") setEditing({ path: label, field: "name", value: stringAttribute(node, "name") ?? "" });
			return;
		}
		const worldPoint = toWorld(event.clientX, event.clientY);
		const hit = hitNode(worldPoint.x, worldPoint.y);
		if (!hit || findItem(hit.box.root)?.kind === "board") return;
		const current = getDefaultStore().get(primarySelectionAtom);
		const currentNode = pageNode(current, page);
		const leafText = (node: ElementNode | undefined) => (node && elements(node.children).length === 0 && node.tag !== "Frame" ? elementText(node) : undefined);
		const text = leafText(currentNode);
		if (current && text !== undefined && isWithin(hit.path, current)) {
			setEditing({ path: current, field: "text", value: text });
			return;
		}
		const deeper = deeperPath(hit.path, hit.box.root);
		if (!deeper) return;
		select(deeper);
		const deeperText = leafText(pageNode(deeper, page));
		if (deeperText !== undefined) setEditing({ path: deeper, field: "text", value: deeperText });
	};

	const onContextMenu = (event: React.MouseEvent) => {
		event.preventDefault();
		const worldPoint = toWorld(event.clientX, event.clientY);
		const path = hoverPathAt(event, worldPoint.x, worldPoint.y);
		if (!path) select(null);
		else if (!getDefaultStore().get(selectedPathsAtom).includes(path)) select(path);
		getDefaultStore().set(menuAtom, { x: event.clientX, y: event.clientY, items: canvasMenu() });
	};

	const onDrop = (event: React.DragEvent) => {
		const data = event.dataTransfer.getData("application/x-open-design");
		if (!data) return;
		event.preventDefault();
		const worldPoint = toWorld(event.clientX, event.clientY);
		const container = insertTargetAtPoint(worldPoint.x, worldPoint.y);
		if (!container) return toast("Drop it on a frame", "error");
		const dropped: unknown = JSON.parse(data);
		const kind = typeof dropped === "object" && dropped !== null ? Reflect.get(dropped, "kind") : undefined;
		const name = typeof dropped === "object" && dropped !== null ? Reflect.get(dropped, "name") : undefined;
		if (typeof name !== "string") return;
		if (kind === "component") insertComponent(name, container);
		else if (kind === "icon") insertMarkup(TEMPLATES.icon(name), container);
	};

	// ── Overlay geometry, in screen pixels ───────────────────────
	const toScreen = (rect: Rect): Rect => ({ x: rect.x * currentView.zoom + currentView.x, y: rect.y * currentView.zoom + currentView.y, w: rect.w * currentView.zoom, h: rect.h * currentView.zoom });
	const liveWorldRect = (path: Path | null): Rect | null => {
		if (!path) return null;
		if (resize && resize.path === path) return resize.rect;
		const section = sections.find((sectionBox) => sectionBox.path === path);
		if (section) {
			const moveOffset = moved(path);
			return { ...section, x: section.x + (moveOffset?.dx ?? 0), y: section.y + (moveOffset?.dy ?? 0) };
		}
		return worldRect(path);
	};
	const selectedRects = selected.map((selectedPath) => ({ path: selectedPath, rect: liveWorldRect(selectedPath) })).filter((entry): entry is { path: Path; rect: Rect } => entry.rect !== null);
	const selectionBounds = bounds(selectedRects.map((entry) => entry.rect));
	const hoverRect = hover && !selected.includes(hover) ? liveWorldRect(hover) : null;
	const hoverNode = pageNode(hover, page);
	const selectionNode = pageNode(selection, page);
	const single = selected.length === 1 && !!selectionNode;
	const onBoard = page?.name === SYSTEM_PAGE;
	const canResize = single && !onBoard && selectionNode.tag !== "Section" && selectionNode.tag !== "Component" && selectionNode.tag !== "Icon";

	let measures: Measure[] = [];
	if (alt && selectionBounds && !drag) {
		if (hoverRect) measures = measureLines(selectionBounds, hoverRect);
		else if (selection && parentPath(selection)) {
			const parentRect = liveWorldRect(parentPath(selection));
			if (parentRect) measures = measureLines(selectionBounds, parentRect);
		}
	}

	const editRect = editing?.field === "text" ? worldRect(editing.path) : null;
	const editElement = editing?.field === "text" ? elementFor(editing.path) : null;
	const editLabel = editing?.field === "name" ? (findItem(editing.path) ?? sections.find((sectionBox) => sectionBox.path === editing.path)) : null;
	const editLabelScreen = editLabel ? toScreen(editLabel) : null;

	const dragging = !!drag && (drag.kind === "resize" || drag.kind === "create" || (drag.kind === "move" && drag.moved) || (drag.kind === "reorder" && drag.active));
	let gridStep = 8;
	while (gridStep * currentView.zoom < 10) gridStep *= 2;
	const dot = gridStep * currentView.zoom;
	const canvasStyle: React.CSSProperties =
		prefs.dotGrid || dragging
			? {
					backgroundImage: "radial-gradient(circle, rgb(0 0 0 / 0.18) 1px, transparent 1.3px)",
					backgroundSize: `${dot}px ${dot}px`,
					backgroundPosition: `${currentView.x - dot / 2}px ${currentView.y - dot / 2}px`,
				}
			: {};
	const cursor = drag?.kind === "pan" ? "grabbing" : space || tool === "hand" ? "grab" : tool === "comment" ? COMMENT_CURSOR : tool !== "move" ? "crosshair" : undefined;
	const tint = (path: Path | null) => {
		const node = pageNode(path, page);
		if (!node) return "";
		return node.tag === "Component" || (isComponentTag(node.tag) && !isPositioned(node) && node.tag !== "Icon") ? " comp" : "";
	};

	return (
		<div
			ref={canvasRef}
			className="canvas"
			style={{ ...canvasStyle, cursor }}
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={onPointerUp}
			onPointerLeave={() => !drag && getDefaultStore().set(hoverAtom, null)}
			onDoubleClick={onDoubleClick}
			onContextMenu={onContextMenu}
			onDragOver={(event) => {
				if (event.dataTransfer.types.includes("application/x-open-design")) event.preventDefault();
			}}
			onDrop={onDrop}
		>
			<div className="world" style={{ transform: `translate(${currentView.x}px, ${currentView.y}px) scale(${currentView.zoom})` }}>
				{sections.map((sectionBox) => {
					const moveOffset = moved(sectionBox.path);
					return (
						<div
							key={`s${sectionBox.path}`}
							className={`section${selected.includes(sectionBox.path) ? " selected" : ""}${hover === sectionBox.path ? " hover" : ""}`}
							style={{ left: sectionBox.x + (moveOffset?.dx ?? 0), top: sectionBox.y + (moveOffset?.dy ?? 0), width: sectionBox.w, height: sectionBox.h }}
						/>
					);
				})}
				<FrameLayer key={pageName} items={items} world={frameWorld} view={currentView} canvasSize={size} offsetOf={moved} pinnedRoots={pinnedRoots} onMeasure={measureFrame} />
			</div>
			<FrameWorld cssVersion={cssVersion} view={currentView} onWorldReady={setFrameWorld} />

			{currentView.zoom >= 8 && prefs.pixelGrid && <div className="pixel-grid" style={{ backgroundSize: `${currentView.zoom}px ${currentView.zoom}px`, backgroundPosition: `${currentView.x}px ${currentView.y}px` }} />}

			{prefs.layoutGrids && <LayoutGrids items={items} page={page} moved={moved} toScreen={toScreen} zoom={currentView.zoom} canvasSize={size} />}

			<CanvasLabels sections={sections} items={items} selected={selected} hover={hover} moved={moved} toScreen={toScreen} canvasSize={size} />

			{hoverRect && !drag && <div className={`outline hover${tint(hover)}${hoverNode?.tag === "Section" ? " section" : ""}`} style={box(toScreen(hoverRect))} />}
			{selected.length > 1 && selectedRects.map((entry) => <div key={`o${entry.path}`} className={`outline selected thin${tint(entry.path)}`} style={box(toScreen(entry.rect))} />)}
			{selectionBounds && !editing && (
				<div className={`outline selected${single ? tint(selection) : ""}`} style={box(toScreen(selectionBounds))}>
					<div className="size-tag">
						{Math.round(selectionBounds.w)} × {Math.round(selectionBounds.h)}
					</div>
					{canResize && EDGES.map((edge) => <div key={edge} className={`handle ${edge}${edge.length === 2 ? " corner" : ""}`} data-handle={edge} />)}
				</div>
			)}
			{marquee && <div className="marquee" style={box(toScreen(marquee))} />}
			{createRect && (
				<div className={`create-rect ${tool}`} style={box(toScreen(createRect))}>
					<div className="size-tag">
						{createRect.w} × {createRect.h}
					</div>
				</div>
			)}
			<SnapGuides guides={guides} toScreen={toScreen} />
			<Distances measures={measures} toScreen={toScreen} />
			{alt && hoverRect && !drag && <div className="outline measure-target" style={box(toScreen(hoverRect))} />}
			{drop && <div className="drop-line" style={box(toScreen(drop.line))} />}
			{editing && editRect && isStyledElement(editElement) && (
				<TextEditor
					key={editing.path}
					element={editElement}
					screenRect={toScreen(editRect)}
					zoom={currentView.zoom}
					inlineEditor={inlineEditor}
				/>
			)}
			{editLabelScreen && <NameInput inlineEditor={inlineEditor} screenRect={editLabelScreen} labelHeight={sections.some((sectionBox) => sectionBox.path === editing?.path) ? 26 : 22} />}
			<CommentLayer items={items} toScreen={toScreen} size={size} />
			{prefs.rulers && <Rulers view={currentView} width={size.w} height={size.h} selection={selectionBounds} />}
			{items.length === 0 && page && !page.error && (
				<div className="canvas-empty">
					<p>This page is empty.</p>
					<p className="muted">Press F and drag to draw a frame, or write a &lt;Section&gt; in {page.name}.design.jsx.</p>
				</div>
			)}
		</div>
	);
}

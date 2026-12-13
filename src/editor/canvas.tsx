import { getDefaultStore, useAtomValue } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Point, Size } from "../core/geometry";
import { type Path, isWithin } from "../core/parse";
import { pageFileName } from "../core/project";
import { type Rect, offsetRect, setBoxes } from "./boxes";
import { editAtDoubleClick } from "./canvas/canvas-double-click";
import { dropOnCanvas } from "./canvas/canvas-drop";
import { canvasOverlay } from "./canvas/canvas-overlay";
import { pressWithMoveTool } from "./canvas/canvas-press";
import { hoverPathAt } from "./canvas/canvas-scene";
import { canvasCursor, canvasToScreen, dotGridStyle, screenToCanvas } from "./canvas/canvas-view";
import type { CanvasScene, Drag, PanDrag, PointerMove } from "./canvas/canvas.types";
import { updateCreateDrag, finishCreateDrag } from "./canvas/create-drag";
import { FrameLayer } from "./canvas/frame-layer";
import { FrameWorld } from "./canvas/frame-world";
import { NameInput, useInlineEditor } from "./canvas/inline-edit";
import { useHeldKeys, useWheelNavigation } from "./canvas/input";
import { updateMarqueeDrag } from "./canvas/marquee-drag";
import { finishMoveDrag, updateMoveDrag } from "./canvas/move-drag";
import { CanvasLabels, DistanceOverlays, LayoutGridOverlays, SnapGuides } from "./canvas/overlays";
import { finishReorderDrag, updateReorderDrag } from "./canvas/reorder-drag";
import { finishResizeDrag, updateResizeDrag } from "./canvas/resize-drag";
import { TextEditor } from "./canvas/text-editor";
import { CommentLayer, startCommentAt } from "./comments";
import { DRAG_PAYLOAD_TYPE } from "./drag-payload";
import { layoutPage } from "./layout";
import { selectionMenu } from "./menu-items";
import { preferencesAtom } from "./prefs.atoms";
import { cssVersionAtom, currentPageAtom, pageNameAtom, primarySelectionAtom, projectAtom, select, selectedPathsAtom, currentViewAtom, viewsAtom, type View } from "./project.atoms";
import { Rulers } from "./rulers";
import { eventElement } from "./ui";
import { newLayerTextEditAtom, hoverAtom, layoutVersionAtom, menuAtom, toolAtom } from "./ui.atoms";
import { fitView } from "./view-actions";

const MIN_DRAG = 3;
const FIRST_VIEW: View = { x: 0, y: 0, zoom: 0.25 };
const store = getDefaultStore();

export function Canvas() {
	const page = useAtomValue(currentPageAtom);
	const project = useAtomValue(projectAtom);
	const cssVersion = useAtomValue(cssVersionAtom);
	const primaryPath = useAtomValue(primarySelectionAtom);
	const selectedPaths = useAtomValue(selectedPathsAtom);
	const hover = useAtomValue(hoverAtom);
	const view = useAtomValue(currentViewAtom) ?? FIRST_VIEW;
	const pageName = useAtomValue(pageNameAtom);
	const tool = useAtomValue(toolAtom);
	const preferences = useAtomValue(preferencesAtom);
	const textEditRequestPath = useAtomValue(newLayerTextEditAtom);
	// The outlines measure the frames, so the canvas renders again when a frame has drawn.
	const layoutVersion = useAtomValue(layoutVersionAtom);
	const inlineEditor = useInlineEditor(page, layoutVersion);
	const { editing, setEditing } = inlineEditor;

	const canvasRef = useRef<HTMLDivElement>(null);
	const [canvasSize, setCanvasSize] = useState<Size>({ w: 0, h: 0 });
	const initialSizes = new Map<Path, Size>();
	const [measuredSizes, setMeasuredSizes] = useState(initialSizes);
	const [drag, setDrag] = useState<Drag | null>(null);
	const [frameWorld, setFrameWorld] = useState<HTMLElement | null>(null);
	const { space, alt } = useHeldKeys();

	const { boxes, sections } = useMemo(() => layoutPage(page, project, measuredSizes), [page, project, measuredSizes]);

	const moveOffset = drag?.kind === "move" ? drag.offset : null;
	const movedOffset = useCallback((boxPath: Path) => (moveOffset?.paths.some((path) => isWithin(boxPath, path)) ? moveOffset : null), [moveOffset]);
	const pinnedBoxPaths = useMemo(() => {
		const pinnedPaths = textEditRequestPath ? [...selectedPaths, textEditRequestPath] : selectedPaths;
		const pinnedBoxes = boxes.filter((canvasBox) => pinnedPaths.some((path) => isWithin(path, canvasBox.boxPath) || canvasBox.extraRootPaths?.includes(path)));
		const boxPaths = pinnedBoxes.map((canvasBox) => canvasBox.boxPath);
		return new Set(boxPaths);
	}, [boxes, selectedPaths, textEditRequestPath]);
	const measureFrame = useCallback((boxPath: Path, width: number, height: number) => {
		setMeasuredSizes((sizes) => {
			const knownSize = sizes.get(boxPath);
			if (knownSize && knownSize.w === width && knownSize.h === height) return sizes;
			const nextSizes = new Map(sizes);
			return nextSizes.set(boxPath, { w: width, h: height });
		});
	}, []);
	const shownBoxes = boxes.map((canvasBox) => {
		const offset = movedOffset(canvasBox.boxPath);
		const rect = offsetRect(canvasBox, offset);
		return { boxPath: canvasBox.boxPath, extraRootPaths: canvasBox.extraRootPaths, ...rect };
	});
	setBoxes(shownBoxes);

	useEffect(() => {
		const element = canvasRef.current;
		if (!element) return;
		const observer = new ResizeObserver(() => setCanvasSize({ w: element.clientWidth, h: element.clientHeight }));
		observer.observe(element);
		return () => observer.disconnect();
	}, []);

	// Fit the page when it is first shown, and again on a resize until the user moves the view.
	const initialAutoFitPageNames = new Set<string>();
	const autoFitPageNames = useRef(initialAutoFitPageNames);
	const hasBoxes = boxes.length > 0;
	useEffect(() => {
		if (!hasBoxes || canvasSize.w === 0) return;
		if (!store.get(viewsAtom)[pageName]) autoFitPageNames.current.add(pageName);
		if (autoFitPageNames.current.has(pageName)) fitView();
	}, [hasBoxes, pageName, canvasSize.w, canvasSize.h]);

	const toCanvasPoint = useCallback(
		(event: React.MouseEvent): Point => {
			const canvasRect = canvasRef.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
			const canvasCorner = { x: canvasRect.left, y: canvasRect.top };
			return screenToCanvas({ x: event.clientX, y: event.clientY }, canvasCorner, view);
		},
		[view.x, view.y, view.zoom],
	);

	const setView = (nextView: View) => {
		autoFitPageNames.current.delete(pageName);
		store.set(currentViewAtom, nextView);
	};

	useWheelNavigation(canvasRef, view, setView);

	const scene: CanvasScene = { page, boxes, sections, zoom: view.zoom, snaps: preferences.snap };

	const onPointerDown = (event: React.PointerEvent) => {
		if (editing || event.button === 2) return;
		const target = eventElement(event.target);
		if (!target || target.closest(".inline-edit")) return;
		// An inspector field saves on blur, and it must save to the layer that is selected before this press selects another.
		if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
		canvasRef.current?.setPointerCapture(event.pointerId);
		store.set(menuAtom, null);
		const canvasPoint = toCanvasPoint(event);
		const press = { x: event.clientX, y: event.clientY };
		if (event.button === 1 || space || tool === "hand") {
			setDrag({ kind: "pan", press, viewAtPress: { x: view.x, y: view.y } });
			return;
		}
		if (tool === "comment") {
			// The default action of this press takes the focus from the text box that the comment opens.
			event.preventDefault();
			startCommentAt(canvasPoint, boxes);
			return;
		}
		if (tool !== "move") {
			setDrag({ kind: "create", press, canvasStart: canvasPoint, pastDragThreshold: false, rect: null, guides: [] });
			return;
		}
		const startedDrag = pressWithMoveTool(event, target, canvasPoint, scene);
		if (startedDrag) setDrag(startedDrag);
	};

	const hoverUnderPointer = (event: React.PointerEvent, canvasPoint: Point) => {
		if (editing) return;
		const path = tool === "move" ? hoverPathAt(scene, event, canvasPoint) : null;
		if (path !== store.get(hoverAtom)) store.set(hoverAtom, path);
	};

	const readPointerMove = (activeDrag: Drag, event: React.PointerEvent, canvasPoint: Point): PointerMove => {
		const dx = event.clientX - activeDrag.press.x;
		const dy = event.clientY - activeDrag.press.y;
		const pastDragThreshold = Math.abs(dx) > MIN_DRAG || Math.abs(dy) > MIN_DRAG;
		return { dx, dy, canvasPoint, pastDragThreshold, shiftKey: event.shiftKey, metaKey: event.metaKey };
	};

	/** Null while a move, a reorder or a new layer has not left the press. */
	const updateDrag = (activeDrag: Exclude<Drag, PanDrag>, pointerMove: PointerMove): Drag | null => {
		if (activeDrag.kind === "marquee") return updateMarqueeDrag(activeDrag, pointerMove, scene);
		if (activeDrag.kind === "resize") return updateResizeDrag(activeDrag, pointerMove, scene);
		if (!pointerMove.pastDragThreshold && !activeDrag.pastDragThreshold) return null;
		if (activeDrag.kind === "move") return updateMoveDrag(activeDrag, pointerMove, scene);
		if (activeDrag.kind === "reorder") return updateReorderDrag(activeDrag, pointerMove, scene);
		return updateCreateDrag(activeDrag, pointerMove, scene, tool);
	};

	const onPointerMove = (event: React.PointerEvent) => {
		const canvasPoint = toCanvasPoint(event);
		if (!drag) return hoverUnderPointer(event, canvasPoint);
		const pointerMove = readPointerMove(drag, event, canvasPoint);
		if (drag.kind === "pan") return setView({ zoom: view.zoom, x: drag.viewAtPress.x + pointerMove.dx, y: drag.viewAtPress.y + pointerMove.dy });
		const updatedDrag = updateDrag(drag, pointerMove);
		if (updatedDrag) setDrag(updatedDrag);
	};

	const onPointerUp = () => {
		if (drag?.kind === "move") finishMoveDrag(drag);
		else if (drag?.kind === "reorder") finishReorderDrag(drag);
		else if (drag?.kind === "resize") finishResizeDrag(drag, page);
		else if (drag?.kind === "create") finishCreateDrag(drag, scene, tool);
		setDrag(null);
	};

	const onDoubleClick = (event: React.MouseEvent) => {
		if (tool !== "move") return;
		const canvasPoint = toCanvasPoint(event);
		editAtDoubleClick(event, canvasPoint, scene, setEditing);
	};

	const onContextMenu = (event: React.MouseEvent) => {
		event.preventDefault();
		const canvasPoint = toCanvasPoint(event);
		const path = hoverPathAt(scene, event, canvasPoint);
		if (!path) select(null);
		else if (!store.get(selectedPathsAtom).includes(path)) select(path);
		const items = selectionMenu();
		store.set(menuAtom, { x: event.clientX, y: event.clientY, items });
	};

	const onDrop = (event: React.DragEvent) => {
		const canvasPoint = toCanvasPoint(event);
		dropOnCanvas(event, canvasPoint, scene);
	};

	const toScreen = (rect: Rect): Rect => canvasToScreen(rect, view);
	const {
		sectionOutlines,
		selectionRect,
		hoverOutline,
		thinOutlines,
		selectionOutline,
		resizeHandles,
		marqueeStyle,
		createOutline,
		guides,
		measures,
		measureTargetStyle,
		dropLineStyle,
		textEditor,
		editLabelScreenRect,
		labelHeight,
	} = canvasOverlay({ page, boxes, sections, drag, hover, selectedPaths, primaryPath, isAltHeld: alt, editing, movedOffset, toScreen });

	const draggingLayers = !!drag && (drag.kind === "resize" || drag.kind === "create" || (drag.kind === "move" && drag.pastDragThreshold) || (drag.kind === "reorder" && drag.pastDragThreshold));
	const gridStyle = preferences.dotGrid || draggingLayers ? dotGridStyle(view) : {};
	const cursor = canvasCursor(drag, space, tool);
	const showsPixelGrid = view.zoom >= 8 && preferences.pixelGrid;
	const pixelGridStyle = { backgroundSize: `${view.zoom}px ${view.zoom}px`, backgroundPosition: `${view.x}px ${view.y}px` };
	const emptyFileName = !hasBoxes && page && !page.error ? pageFileName(page.name) : null;
	const worldStyle = { transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` };
	const projection = { movedOffset, toScreen, canvasSize };
	const clearHover = () => {
		if (!drag) store.set(hoverAtom, null);
	};
	const allowDrop = (event: React.DragEvent) => {
		if (event.dataTransfer.types.includes(DRAG_PAYLOAD_TYPE)) event.preventDefault();
	};

	return (
		<div
			ref={canvasRef}
			className="canvas"
			style={{ ...gridStyle, cursor }}
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={onPointerUp}
			onPointerLeave={clearHover}
			onDoubleClick={onDoubleClick}
			onContextMenu={onContextMenu}
			onDragOver={allowDrop}
			onDrop={onDrop}
		>
			<div className="world" style={worldStyle}>
				{sectionOutlines.map((sectionOutline) => (
					<div key={`s${sectionOutline.path}`} className={sectionOutline.className} style={sectionOutline.style} />
				))}
				<FrameLayer key={pageName} boxes={boxes} frameWorld={frameWorld} view={view} canvasSize={canvasSize} movedOffset={movedOffset} pinnedBoxPaths={pinnedBoxPaths} onMeasure={measureFrame} />
			</div>
			<FrameWorld cssVersion={cssVersion} view={view} onWorldReady={setFrameWorld} />

			{showsPixelGrid && <div className="pixel-grid" style={pixelGridStyle} />}

			{preferences.layoutGrids && <LayoutGridOverlays boxes={boxes} page={page} zoom={view.zoom} projection={projection} />}

			<CanvasLabels sections={sections} boxes={boxes} selectedPaths={selectedPaths} hover={hover} projection={projection} />

			{hoverOutline && <div className={hoverOutline.className} style={hoverOutline.style} />}
			{thinOutlines.map((outline) => (
				<div key={`o${outline.path}`} className={outline.className} style={outline.style} />
			))}
			{selectionOutline && (
				<div className={selectionOutline.className} style={selectionOutline.style}>
					<div className="size-tag">
						{selectionOutline.width} × {selectionOutline.height}
					</div>
					{resizeHandles.map(({ edge, className }) => (
						<div key={edge} className={className} data-handle={edge} />
					))}
				</div>
			)}
			{marqueeStyle && <div className="marquee" style={marqueeStyle} />}
			{createOutline && (
				<div className={`create-rect ${tool}`} style={createOutline.style}>
					<div className="size-tag">
						{createOutline.width} × {createOutline.height}
					</div>
				</div>
			)}
			<SnapGuides guides={guides} toScreen={toScreen} />
			<DistanceOverlays measures={measures} toScreen={toScreen} />
			{measureTargetStyle && <div className="outline measure-target" style={measureTargetStyle} />}
			{dropLineStyle && <div className="drop-line" style={dropLineStyle} />}
			{textEditor && <TextEditor key={textEditor.path} element={textEditor.element} screenRect={textEditor.screenRect} zoom={view.zoom} inlineEditor={inlineEditor} />}
			{editLabelScreenRect && <NameInput inlineEditor={inlineEditor} screenRect={editLabelScreenRect} labelHeight={labelHeight} />}
			<CommentLayer boxes={boxes} toScreen={toScreen} canvasSize={canvasSize} />
			{preferences.rulers && <Rulers view={view} size={canvasSize} selection={selectionRect} />}
			{emptyFileName && (
				<div className="canvas-empty">
					<p>This page is empty.</p>
					<p className="muted">Press F and drag to draw a frame, or write a &lt;Section&gt; in {emptyFileName}.</p>
				</div>
			)}
		</div>
	);
}

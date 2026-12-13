import { parentPath, type Path } from "../../core/parse";
import { SYSTEM_PAGE } from "../../core/tokens";
import { nodeAtPath } from "../actions";
import { type Rect, bounds, elementFor, offsetRect, positionStyle, nodeCanvasRect } from "../boxes";
import { componentClassSuffix } from "./canvas-view";
import type { CanvasOverlayInput } from "./canvas.types";
import { measureLines } from "./measure";
import { SECTION_LABEL_OFFSET } from "./overlays";
import { EDGES } from "./resize";
import { isStyledElement } from "./text-editor";

const NAME_INPUT_OFFSET = 22;

export function canvasOverlay({ page, boxes, sections, drag, hover, selectedPaths, primaryPath, isAltHeld, editing, movedOffset, toScreen }: CanvasOverlayInput) {
	const screenStyle = (rect: Rect) => {
		const screenRect = toScreen(rect);
		return positionStyle(screenRect);
	};
	const liveCanvasRect = (path: Path | null): Rect | null => {
		if (!path) return null;
		if (drag?.kind === "resize" && drag.resized && drag.path === path) return drag.resized;
		const section = sections.find((sectionBox) => sectionBox.path === path);
		if (!section) return nodeCanvasRect(path);
		const offset = movedOffset(path);
		return offsetRect(section, offset);
	};
	const selectedRects = selectedPaths.flatMap((path) => {
		const rect = liveCanvasRect(path);
		return rect ? [{ path, rect }] : [];
	});
	const rectsOfSelection = selectedRects.map((selectedRect) => selectedRect.rect);
	const selectionRect = bounds(rectsOfSelection);
	const hoverRect = hover && !selectedPaths.includes(hover) ? liveCanvasRect(hover) : null;
	const primaryNode = nodeAtPath(primaryPath, page);
	const isSingleSelection = selectedPaths.length === 1 && !!primaryNode;
	const onBoard = page?.name === SYSTEM_PAGE;
	const canResize = isSingleSelection && !onBoard && primaryNode.tag !== "Section" && primaryNode.tag !== "Component" && primaryNode.tag !== "Icon";
	const resizeHandles = canResize ? EDGES.map((edge) => ({ edge, className: `handle ${edge}${edge.length === 2 ? " corner" : ""}` })) : [];

	const measureTargetRect = () => {
		if (hoverRect) return hoverRect;
		const parent = primaryPath ? parentPath(primaryPath) : null;
		return parent ? liveCanvasRect(parent) : null;
	};
	const measuredRect = isAltHeld && selectionRect && !drag ? measureTargetRect() : null;
	const measures = selectionRect && measuredRect ? measureLines(selectionRect, measuredRect) : [];

	const hoveredNode = nodeAtPath(hover, page);
	const sectionClassName = hoveredNode?.tag === "Section" ? " section" : "";
	const hoverSuffix = componentClassSuffix(hover, page);
	const hoverOutline =
		hoverRect && !drag
			? {
					className: `outline hover${hoverSuffix}${sectionClassName}`,
					style: screenStyle(hoverRect),
				}
			: null;
	const thinOutlines =
		selectedPaths.length > 1
			? selectedRects.map(({ path, rect }) => {
					const suffix = componentClassSuffix(path, page);
					return { path, className: `outline selected thin${suffix}`, style: screenStyle(rect) };
				})
			: [];
	const primarySuffix = isSingleSelection ? componentClassSuffix(primaryPath, page) : "";
	const selectionOutline =
		selectionRect && !editing
			? {
					className: `outline selected${primarySuffix}`,
					style: screenStyle(selectionRect),
					width: Math.round(selectionRect.w),
					height: Math.round(selectionRect.h),
				}
			: null;
	const marqueeStyle = drag?.kind === "marquee" && drag.rect ? screenStyle(drag.rect) : null;
	const createRect = drag?.kind === "create" ? drag.rect : null;
	const createOutline = createRect ? { style: screenStyle(createRect), width: createRect.w, height: createRect.h } : null;
	const guides = drag?.kind === "move" || drag?.kind === "resize" || drag?.kind === "create" ? drag.guides : [];
	const measureTargetStyle = isAltHeld && hoverRect && !drag ? screenStyle(hoverRect) : null;
	const dropLineStyle = drag?.kind === "reorder" && drag.drop ? screenStyle(drag.drop.line) : null;

	const editRect = editing?.field === "text" ? nodeCanvasRect(editing.path) : null;
	const editElement = editing?.field === "text" ? elementFor(editing.path) : null;
	const textEditor = editing && editRect && isStyledElement(editElement) ? { path: editing.path, element: editElement, screenRect: toScreen(editRect) } : null;
	const editedSection = sections.find((sectionBox) => sectionBox.path === editing?.path);
	const editLabelBox = editing?.field === "name" ? (boxes.find((canvasBox) => canvasBox.boxPath === editing.path) ?? editedSection) : null;
	const editLabelScreenRect = editLabelBox ? toScreen(editLabelBox) : null;
	const labelHeight = editedSection ? SECTION_LABEL_OFFSET : NAME_INPUT_OFFSET;

	const sectionOutlines = sections.map((sectionBox) => {
		const offset = movedOffset(sectionBox.path);
		const rect = offsetRect(sectionBox, offset);
		const className = `section${selectedPaths.includes(sectionBox.path) ? " selected" : ""}${hover === sectionBox.path ? " hover" : ""}`;
		const style = positionStyle(rect);
		return { path: sectionBox.path, className, style };
	});

	return {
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
	};
}

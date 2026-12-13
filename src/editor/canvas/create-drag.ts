import { DEFAULT_FRAME_SIZE } from "../../core/frames";
import type { Point } from "../../core/geometry";
import { type Rect, rectBetween } from "../boxes";
import { NO_SNAP } from "./snap";
import { insertTargetAtPoint, snapOffset } from "./canvas-scene";
import type { CanvasScene, CreateDrag, PointerMove } from "./canvas.types";
import { TEMPLATES, addFrame, addSection, insertMarkup } from "../insert-actions";
import { type Tool, setTool, toast } from "../ui.atoms";

export function updateCreateDrag(drag: CreateDrag, pointerMove: PointerMove, scene: CanvasScene, tool: Tool): CreateDrag {
	const { canvasStart } = drag;
	const corner = pointerMove.shiftKey ? squareCorner(canvasStart, pointerMove.canvasPoint) : pointerMove.canvasPoint;
	const snapsCorner = tool === "frame" || tool === "section";
	const snap = snapsCorner ? snapOffset(scene, { x: corner.x, y: corner.y, w: 0, h: 0 }, [], { x: [corner.x], y: [corner.y] }) : NO_SNAP;
	const rect = roundedRectBetween(canvasStart, { x: corner.x + snap.dx, y: corner.y + snap.dy });
	return { ...drag, pastDragThreshold: true, rect, guides: snap.guides };
}

/** A press without a drag, or a drag of a few pixels, makes a layer of the default size. */
export function finishCreateDrag(drag: CreateDrag, scene: CanvasScene, tool: Tool): void {
	const rect = drag.pastDragThreshold && drag.rect && drag.rect.w > 2 && drag.rect.h > 2 ? drag.rect : null;
	const { canvasStart } = drag;
	const insertTarget = insertTargetAtPoint(scene, canvasStart);
	if (tool === "frame") {
		if (insertTarget) {
			const markup = TEMPLATES.frame(rect?.w, rect?.h);
			insertMarkup(markup, insertTarget);
		} else {
			const size = rect ? { w: rect.w, h: rect.h } : DEFAULT_FRAME_SIZE;
			const at = rect ? { x: rect.x, y: rect.y } : { x: Math.round(canvasStart.x), y: Math.round(canvasStart.y) };
			addFrame(size, at);
		}
	} else if (tool === "section") {
		addSection({ x: rect?.x ?? canvasStart.x, y: rect?.y ?? canvasStart.y });
	} else if (!insertTarget) {
		toast(`Draw the ${tool === "text" ? "text" : "rectangle"} inside a frame`, "error");
	} else if (tool === "rect") {
		const markup = TEMPLATES.rect(rect?.w, rect?.h);
		insertMarkup(markup, insertTarget);
	} else if (tool === "text") {
		const markup = TEMPLATES.text();
		insertMarkup(markup, insertTarget, { editText: true });
	}
	setTool("move");
}

function squareCorner(start: Point, corner: Point): Point {
	const width = Math.abs(corner.x - start.x);
	const height = Math.abs(corner.y - start.y);
	const side = Math.max(width, height);
	const directionX = Math.sign(corner.x - start.x || 1);
	const directionY = Math.sign(corner.y - start.y || 1);
	return { x: start.x + directionX * side, y: start.y + directionY * side };
}

function roundedRectBetween(start: Point, corner: Point): Rect {
	const rect = rectBetween(start, corner);
	const x = Math.round(rect.x);
	const y = Math.round(rect.y);
	const w = Math.round(rect.w);
	const h = Math.round(rect.h);
	return { x, y, w, h };
}

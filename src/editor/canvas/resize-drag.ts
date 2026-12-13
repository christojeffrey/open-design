import { getDefaultStore } from "jotai";
import { writeProperty } from "../../core/classes";
import { nodeClasses, setAttributes, setClasses } from "../../core/edit";
import type { Point } from "../../core/geometry";
import type { Page } from "../../core/project";
import { nodeAtPath, nodePosition } from "../actions";
import { nodeCanvasRect } from "../boxes";
import { edit } from "../page-edits";
import { primarySelectionAtom } from "../project.atoms";
import { snapOffset } from "./canvas-scene";
import type { CanvasScene, PointerMove, ResizeDrag } from "./canvas.types";
import { EDGES, movingLines, resizeRect, snappedPixelRect } from "./resize";
import { NO_SNAP } from "./snap";

export function startResizeDrag(target: Element, press: Point, scene: CanvasScene): ResizeDrag | null {
	const handleName = target.closest("[data-handle]")?.getAttribute("data-handle");
	const edge = EDGES.find((candidateEdge) => candidateEdge === handleName);
	const path = getDefaultStore().get(primarySelectionAtom);
	const node = nodeAtPath(path, scene.page);
	if (!edge || !path || !node) return null;
	const rect = nodeCanvasRect(path);
	if (!rect) return null;
	const position = nodePosition(path, node);
	const frameOrigin = node.tag === "Frame" ? position : null;
	return { kind: "resize", press, path, edge, rect, frameOrigin, resized: null, guides: [] };
}

export function updateResizeDrag(drag: ResizeDrag, pointerMove: PointerMove, scene: CanvasScene): ResizeDrag {
	const distance = { x: pointerMove.dx / scene.zoom, y: pointerMove.dy / scene.zoom };
	const freeRect = resizeRect(drag.rect, drag.edge, distance, { keepRatio: pointerMove.shiftKey });
	const lines = movingLines(freeRect, drag.edge);
	const snap = drag.frameOrigin && !pointerMove.metaKey ? snapOffset(scene, freeRect, [drag.path], lines) : NO_SNAP;
	const resized = snappedPixelRect(freeRect, drag.edge, snap);
	return { ...drag, resized, guides: snap.guides };
}

export function finishResizeDrag({ resized, rect, frameOrigin, path, edge }: ResizeDrag, page: Page | undefined): void {
	if (!resized) return;
	const { w, h } = resized;
	if (frameOrigin) {
		const x = frameOrigin.x + resized.x - rect.x;
		const y = frameOrigin.y + resized.y - rect.y;
		edit((text) => setAttributes(text, path, { w, h, x, y }));
		return;
	}
	const node = nodeAtPath(path, page);
	if (!node) return;
	let classes = nodeClasses(node);
	if (/[ew]/.test(edge)) classes = writeProperty(classes, "width", `w-[${w}px]`);
	if (/[ns]/.test(edge)) classes = writeProperty(classes, "height", `h-[${h}px]`);
	edit((text) => setClasses(text, path, classes));
}

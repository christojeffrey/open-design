import { moveNode } from "../../core/edit";
import { reorderDrop } from "./drop-target";
import type { CanvasScene, PointerMove, ReorderDrag } from "./canvas.types";
import { edit } from "../page-edits";

export function updateReorderDrag(drag: ReorderDrag, pointerMove: PointerMove, scene: CanvasScene): ReorderDrag {
	const lineWidth = 2 / scene.zoom;
	const drop = reorderDrop(scene.page, drag.path, pointerMove.canvasPoint, lineWidth);
	return { ...drag, pastDragThreshold: true, drop };
}

export function finishReorderDrag({ pastDragThreshold, drop, path }: ReorderDrag): void {
	if (!pastDragThreshold || !drop) return;
	edit((text) => moveNode(text, path, drop.parent, drop.index));
}

import type { Point } from "../../core/geometry";
import { insertTargetAtPoint } from "./canvas-scene";
import type { CanvasScene } from "./canvas.types";
import { DRAG_PAYLOAD_TYPE, readDragPayload } from "../drag-payload";
import { TEMPLATES, insertComponent, insertMarkup } from "../insert-actions";
import { toast } from "../ui.atoms";

export function dropOnCanvas(event: React.DragEvent, canvasPoint: Point, scene: CanvasScene): void {
	const payloadText = event.dataTransfer.getData(DRAG_PAYLOAD_TYPE);
	if (!payloadText) return;
	event.preventDefault();
	const insertTarget = insertTargetAtPoint(scene, canvasPoint);
	if (!insertTarget) return toast("Drop it on a frame", "error");
	const payload = readDragPayload(payloadText);
	if (!payload) return;
	if (payload.kind === "component") return insertComponent(payload.name, insertTarget);
	const markup = TEMPLATES.icon(payload.name);
	insertMarkup(markup, insertTarget);
}

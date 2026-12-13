import { getDefaultStore } from "jotai";
import type { Point } from "../../core/geometry";
import type { Path } from "../../core/parse";
import { isPositioned, nodeAtPath } from "../actions";
import { nodeAtPoint } from "../boxes";
import { pathToSelect } from "./picking";
import { boxAt, sectionAt, selectPressedLayer } from "./canvas-scene";
import type { CanvasScene, Drag } from "./canvas.types";
import { startMoveDrag } from "./move-drag";
import { startResizeDrag } from "./resize-drag";
import { select, selectedPathsAtom } from "../project.atoms";

/** What a press with the move tool does: selects what is under the pointer, and returns the drag that it starts. */
export function pressWithMoveTool(event: React.PointerEvent, target: Element, canvasPoint: Point, scene: CanvasScene): Drag | null {
	const press = { x: event.clientX, y: event.clientY };
	const resizeDrag = startResizeDrag(target, press, scene);
	if (resizeDrag) return resizeDrag;
	const labelPath = target.closest("[data-label]")?.getAttribute("data-label");
	if (labelPath) return selectAndMove(event, labelPath, scene);
	const hit = nodeAtPoint(canvasPoint);
	if (!hit) {
		const section = sectionAt(scene, canvasPoint);
		if (section) return selectAndMove(event, section.path, scene);
		if (!event.shiftKey) select(null);
		const selectionBeforeDrag = event.shiftKey ? getDefaultStore().get(selectedPathsAtom) : [];
		return { kind: "marquee", press, canvasStart: canvasPoint, selectionBeforeDrag, rect: null };
	}
	const { boxPath } = hit.canvasBox;
	if (boxAt(scene, boxPath)?.kind === "board") {
		selectPressedLayer(event, hit.path);
		return null;
	}
	const path = pathToSelect(hit.path, boxPath, { deepest: event.metaKey || event.ctrlKey });
	const selectedPaths = selectPressedLayer(event, path);
	if (event.shiftKey) return null;
	const node = nodeAtPath(path, scene.page);
	if (isPositioned(node)) return startMoveDrag(event, selectedPaths, scene);
	return { kind: "reorder", press, path, pastDragThreshold: false, drop: null };
}

function selectAndMove(event: React.PointerEvent, path: Path, scene: CanvasScene): Drag | null {
	const selectedPaths = selectPressedLayer(event, path);
	return event.shiftKey ? null : startMoveDrag(event, selectedPaths, scene);
}

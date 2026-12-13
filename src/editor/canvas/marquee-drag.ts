import { getDefaultStore } from "jotai";
import { overlaps, rectBetween } from "../boxes";
import type { CanvasScene, PointerMove, MarqueeDrag } from "./canvas.types";
import { selectedPathsAtom } from "../project.atoms";

export function updateMarqueeDrag(drag: MarqueeDrag, pointerMove: PointerMove, scene: CanvasScene): MarqueeDrag {
	const rect = rectBetween(drag.canvasStart, pointerMove.canvasPoint);
	const hitPaths = scene.boxes.filter((box) => box.kind !== "board" && overlaps(box, rect)).map((box) => box.boxPath);
	const addedPaths = hitPaths.filter((hitPath) => !drag.selectionBeforeDrag.includes(hitPath));
	const selectedPaths = [...drag.selectionBeforeDrag, ...addedPaths];
	const store = getDefaultStore();
	const shownPaths = store.get(selectedPathsAtom);
	if (selectedPaths.join() !== shownPaths.join()) store.set(selectedPathsAtom, selectedPaths);
	return { ...drag, rect };
}

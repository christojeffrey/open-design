import { getDefaultStore } from "jotai";
import type { Point } from "../../core/geometry";
import { type ElementNode, elementText, elements, isWithin, stringAttribute } from "../../core/parse";
import { nodeAtPath } from "../actions";
import { nodeAtPoint } from "../boxes";
import type { InlineEditor } from "./inline-edit.types";
import { oneLevelDeeperPath } from "./picking";
import { boxAt } from "./canvas-scene";
import type { CanvasScene } from "./canvas.types";
import { primarySelectionAtom, select } from "../project.atoms";

/** A double-click on a label edits the name. On a layer it edits the text, or goes one level deeper. */
export function editAtDoubleClick(event: React.MouseEvent, canvasPoint: Point, scene: CanvasScene, setEditing: InlineEditor["setEditing"]): void {
	// The pointer capture of the press makes the canvas the target of a double-click.
	const labelPath = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-label]")?.getAttribute("data-label");
	if (labelPath) {
		const node = nodeAtPath(labelPath, scene.page);
		if (!node || node.tag === "Component") return;
		const name = stringAttribute(node, "name") ?? "";
		setEditing({ path: labelPath, field: "name", value: name });
		return;
	}
	const hit = nodeAtPoint(canvasPoint);
	if (!hit || boxAt(scene, hit.canvasBox.boxPath)?.kind === "board") return;
	const selection = getDefaultStore().get(primarySelectionAtom);
	const selectionNode = nodeAtPath(selection, scene.page);
	const selectionText = leafText(selectionNode);
	if (selection && selectionText !== undefined && isWithin(hit.path, selection)) {
		setEditing({ path: selection, field: "text", value: selectionText });
		return;
	}
	const deeperPath = oneLevelDeeperPath(hit.path, hit.canvasBox.boxPath);
	if (!deeperPath) return;
	select(deeperPath);
	const deeperNode = nodeAtPath(deeperPath, scene.page);
	const deeperText = leafText(deeperNode);
	if (deeperText !== undefined) setEditing({ path: deeperPath, field: "text", value: deeperText });
}

/** The text of a layer that holds no layers, unless it is a frame. */
function leafText(node: ElementNode | undefined): string | undefined {
	if (!node || node.tag === "Frame" || elements(node.children).length > 0) return undefined;
	return elementText(node);
}

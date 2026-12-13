import { applyToEach, duplicateNode, setAttributes } from "../../core/edit";
import type { Path } from "../../core/parse";
import { isPositioned, nodeAtPath, nodePosition } from "../actions";
import { type Rect, bounds, nodeCanvasRect } from "../boxes";
import { NO_SNAP, xEdgesAndCenter, yEdgesAndCenter } from "./snap";
import { snapOffset } from "./canvas-scene";
import type { CanvasScene, PointerMove, MoveDrag } from "./canvas.types";
import { edit } from "../page-edits";

/** Null when no node among `paths` is positioned. */
export function startMoveDrag(event: React.PointerEvent, paths: Path[], scene: CanvasScene): MoveDrag | null {
	const positioned = paths.flatMap((path) => {
		const node = nodeAtPath(path, scene.page);
		return node && isPositioned(node) ? [{ path, node }] : [];
	});
	const rects = positioned
		.map(({ path }) => scene.sections.find((section) => section.path === path) ?? nodeCanvasRect(path))
		.filter((rect): rect is Rect => !!rect);
	const rect = bounds(rects);
	if (!rect) return null;
	const starts = positioned.map(({ path, node }) => ({ path, ...nodePosition(path, node) }));
	const press = { x: event.clientX, y: event.clientY };
	return { kind: "move", press, starts, rect, pastDragThreshold: false, duplicate: event.altKey, offset: null, guides: [] };
}

export function updateMoveDrag(drag: MoveDrag, pointerMove: PointerMove, scene: CanvasScene): MoveDrag {
	let moveX = pointerMove.dx / scene.zoom;
	let moveY = pointerMove.dy / scene.zoom;
	if (pointerMove.shiftKey) {
		if (Math.abs(moveX) > Math.abs(moveY)) moveY = 0;
		else moveX = 0;
	}
	const movedRect = { ...drag.rect, x: drag.rect.x + moveX, y: drag.rect.y + moveY };
	const paths = drag.starts.map((start) => start.path);
	const lines = {
		x: pointerMove.shiftKey && moveX === 0 ? [] : xEdgesAndCenter(movedRect),
		y: pointerMove.shiftKey && moveY === 0 ? [] : yEdgesAndCenter(movedRect),
	};
	const snap = pointerMove.metaKey ? NO_SNAP : snapOffset(scene, movedRect, paths, lines);
	const dx = Math.round(moveX + snap.dx);
	const dy = Math.round(moveY + snap.dy);
	return { ...drag, pastDragThreshold: true, offset: { paths, dx, dy }, guides: snap.guides };
}

export function finishMoveDrag({ pastDragThreshold, offset, duplicate, starts }: MoveDrag): void {
	if (!pastDragThreshold || !offset) return;
	const { dx, dy } = offset;
	if (duplicate && starts.length === 1) {
		const [start] = starts;
		edit((text) => {
			const copy = duplicateNode(text, start.path);
			const movedText = setAttributes(copy.text, copy.path, { x: start.x + dx, y: start.y + dy });
			return { text: movedText, path: copy.path };
		});
		return;
	}
	edit((text) => applyToEach(text, starts, (edited, start) => setAttributes(edited, start.path, { x: start.x + dx, y: start.y + dy })));
}

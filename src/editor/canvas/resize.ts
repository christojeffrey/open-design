import type { Point } from "../../core/geometry";
import type { Rect } from "../boxes";
import type { Snap, SnapLines } from "./snap";

export type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export const EDGES: Edge[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

export function resizeRect(start: Rect, edge: Edge, distance: Point, { keepRatio }: { keepRatio: boolean }): Rect {
	const rect = { ...start };
	if (edge.includes("e")) rect.w = start.w + distance.x;
	if (edge.includes("s")) rect.h = start.h + distance.y;
	if (edge.includes("w")) {
		rect.x = start.x + distance.x;
		rect.w = start.w - distance.x;
	}
	if (edge.includes("n")) {
		rect.y = start.y + distance.y;
		rect.h = start.h - distance.y;
	}
	if (!keepRatio || edge.length !== 2) return rect;
	const ratio = start.w / start.h;
	if (rect.w / rect.h > ratio) rect.w = rect.h * ratio;
	else rect.h = rect.w / ratio;
	if (edge.includes("w")) rect.x = start.x + start.w - rect.w;
	if (edge.includes("n")) rect.y = start.y + start.h - rect.h;
	return rect;
}

export function movingLines(rect: Rect, edge: Edge): SnapLines {
	const x = edge.includes("e") ? [rect.x + rect.w] : edge.includes("w") ? [rect.x] : [];
	const y = edge.includes("s") ? [rect.y + rect.h] : edge.includes("n") ? [rect.y] : [];
	return { x, y };
}

export function snappedPixelRect(rect: Rect, edge: Edge, snap: Snap): Rect {
	const westShift = edge.includes("w") ? snap.dx : 0;
	const northShift = edge.includes("n") ? snap.dy : 0;
	const eastShift = edge.includes("e") ? snap.dx : 0;
	const southShift = edge.includes("s") ? snap.dy : 0;
	const x = Math.round(rect.x + westShift);
	const y = Math.round(rect.y + northShift);
	const width = Math.round(rect.w + eastShift - westShift);
	const height = Math.round(rect.h + southShift - northShift);
	const w = Math.max(1, width);
	const h = Math.max(1, height);
	return { x, y, w, h };
}

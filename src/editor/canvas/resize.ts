import type { Rect } from "../boxes";
import type { Snap } from "./snap";

export type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export const EDGES: Edge[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

/** The rectangle after `edge` moved by a distance. A corner can keep the width to height ratio. */
export function resizeRect(start: Rect, edge: Edge, distance: { x: number; y: number }, keepRatio: boolean): Rect {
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

/** The lines of a rectangle that move with `edge`, which are the lines that can snap. */
export function movingLines(rect: Rect, edge: Edge): { x: number[]; y: number[] } {
	const x = edge.includes("e") ? [rect.x + rect.w] : edge.includes("w") ? [rect.x] : [];
	const y = edge.includes("s") ? [rect.y + rect.h] : edge.includes("n") ? [rect.y] : [];
	return { x, y };
}

/** Moves `edge` by the snap distance, in whole pixels and at least 1 pixel wide and high. */
export function snapEdge(rect: Rect, edge: Edge, snap: Snap): Rect {
	const west = edge.includes("w") ? snap.dx : 0;
	const north = edge.includes("n") ? snap.dy : 0;
	const east = edge.includes("e") ? snap.dx : 0;
	const south = edge.includes("s") ? snap.dy : 0;
	return {
		x: Math.round(rect.x + west),
		y: Math.round(rect.y + north),
		w: Math.max(1, Math.round(rect.w + east - west)),
		h: Math.max(1, Math.round(rect.h + south - north)),
	};
}

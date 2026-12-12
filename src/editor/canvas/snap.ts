import type { Rect } from "../boxes";

export type Guide = { axis: "x" | "y"; at: number; from: number; to: number };
export type Snap = { dx: number; dy: number; guides: Guide[] };

export const NO_SNAP: Snap = { dx: 0, dy: 0, guides: [] };

/** Snaps the given x and y lines of a rectangle to the edges and centers of the targets that are nearer than `limit`. */
export function snapRect(rect: Rect, targets: Rect[], lines: { x: number[]; y: number[] }, limit: number): Snap {
	let nearestX = limit + 1;
	let nearestY = limit + 1;
	for (const target of targets) {
		for (const line of lines.x) for (const edge of [target.x, target.x + target.w / 2, target.x + target.w]) if (Math.abs(edge - line) < Math.abs(nearestX)) nearestX = edge - line;
		for (const line of lines.y) for (const edge of [target.y, target.y + target.h / 2, target.y + target.h]) if (Math.abs(edge - line) < Math.abs(nearestY)) nearestY = edge - line;
	}
	const dx = Math.abs(nearestX) <= limit ? nearestX : 0;
	const dy = Math.abs(nearestY) <= limit ? nearestY : 0;
	const snapped = { x: rect.x + dx, y: rect.y + dy, w: rect.w, h: rect.h };
	const xs = lines.x.map((line) => line + dx);
	const ys = lines.y.map((line) => line + dy);
	const out: Guide[] = [];
	for (const target of targets) {
		for (const edge of [target.x, target.x + target.w / 2, target.x + target.w]) {
			if (dx !== 0 || Math.abs(nearestX) <= limit) {
				if (xs.some((line) => Math.abs(line - edge) < 0.5)) out.push({ axis: "x", at: edge, from: Math.min(snapped.y, target.y), to: Math.max(snapped.y + snapped.h, target.y + target.h) });
			}
		}
		for (const edge of [target.y, target.y + target.h / 2, target.y + target.h]) {
			if (dy !== 0 || Math.abs(nearestY) <= limit) {
				if (ys.some((line) => Math.abs(line - edge) < 0.5)) out.push({ axis: "y", at: edge, from: Math.min(snapped.x, target.x), to: Math.max(snapped.x + snapped.w, target.x + target.w) });
			}
		}
	}
	return { dx, dy, guides: out };
}

import { type Rect, offsetRect } from "../boxes";

export type Guide = { axis: "x" | "y"; at: number; from: number; to: number };
export type Snap = { dx: number; dy: number; guides: Guide[] };
export type SnapLines = { x: number[]; y: number[] };

export const NO_SNAP: Snap = { dx: 0, dy: 0, guides: [] };

export function xEdgesAndCenter(rect: Rect): number[] {
	return [rect.x, rect.x + rect.w / 2, rect.x + rect.w];
}

export function yEdgesAndCenter(rect: Rect): number[] {
	return [rect.y, rect.y + rect.h / 2, rect.y + rect.h];
}

/** Snaps the given x and y lines of a rectangle to the edges and centers of `snapRects` that are nearer than `limit`. */
export function findSnap(rect: Rect, snapRects: Rect[], lines: SnapLines, limit: number): Snap {
	let nearestOffsetX = limit + 1;
	let nearestOffsetY = limit + 1;
	for (const snapRect of snapRects) {
		for (const line of lines.x) for (const edge of xEdgesAndCenter(snapRect)) if (Math.abs(edge - line) < Math.abs(nearestOffsetX)) nearestOffsetX = edge - line;
		for (const line of lines.y) for (const edge of yEdgesAndCenter(snapRect)) if (Math.abs(edge - line) < Math.abs(nearestOffsetY)) nearestOffsetY = edge - line;
	}
	const snapsX = Math.abs(nearestOffsetX) <= limit;
	const snapsY = Math.abs(nearestOffsetY) <= limit;
	const dx = snapsX ? nearestOffsetX : 0;
	const dy = snapsY ? nearestOffsetY : 0;
	const snapped = offsetRect(rect, { dx, dy });
	const snappedLinesX = lines.x.map((line) => line + dx);
	const snappedLinesY = lines.y.map((line) => line + dy);
	const guides = snapRects.flatMap((snapRect) => {
		const alignedX = snapsX ? xEdgesAndCenter(snapRect).filter((edge) => snappedLinesX.some((line) => Math.abs(line - edge) < 0.5)) : [];
		const alignedY = snapsY ? yEdgesAndCenter(snapRect).filter((edge) => snappedLinesY.some((line) => Math.abs(line - edge) < 0.5)) : [];
		const top = Math.min(snapped.y, snapRect.y);
		const bottom = Math.max(snapped.y + snapped.h, snapRect.y + snapRect.h);
		const left = Math.min(snapped.x, snapRect.x);
		const right = Math.max(snapped.x + snapped.w, snapRect.x + snapRect.w);
		const verticalGuides: Guide[] = alignedX.map((at) => ({ axis: "x", at, from: top, to: bottom }));
		const horizontalGuides: Guide[] = alignedY.map((at) => ({ axis: "y", at, from: left, to: right }));
		return [...verticalGuides, ...horizontalGuides];
	});
	return { dx, dy, guides };
}

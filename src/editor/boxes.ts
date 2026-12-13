import type { CSSProperties } from "react";
import { isWithin } from "../core/parse";
import type { Path } from "../core/parse";
import type { Offset, Point, Size } from "../core/geometry";

export type Rect = Point & Size;
export type CanvasBox = Rect & { boxPath: Path; extraRootPaths?: Path[] };

let canvasBoxes: CanvasBox[] = [];
const hosts = new Map<Path, HTMLElement>();

export function containsPoint(rect: Rect, point: Point): boolean {
	return point.x >= rect.x && point.y >= rect.y && point.x < rect.x + rect.w && point.y < rect.y + rect.h;
}

export function overlaps(rect: Rect, otherRect: Rect): boolean {
	return rect.x < otherRect.x + otherRect.w && rect.x + rect.w > otherRect.x && rect.y < otherRect.y + otherRect.h && rect.y + rect.h > otherRect.y;
}

export function offsetRect(rect: Rect, offset: Offset | null | undefined): Rect {
	return { x: rect.x + (offset?.dx ?? 0), y: rect.y + (offset?.dy ?? 0), w: rect.w, h: rect.h };
}

export function containsRect(outer: Rect, inner: Rect): boolean {
	return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
}

/** Grows each side by `margin` times the width or the height. */
export function expandRect(rect: Rect, margin: number): Rect {
	return { x: rect.x - rect.w * margin, y: rect.y - rect.h * margin, w: rect.w * (1 + 2 * margin), h: rect.h * (1 + 2 * margin) };
}

export function rectBetween(point: Point, otherPoint: Point): Rect {
	const x = Math.min(point.x, otherPoint.x);
	const y = Math.min(point.y, otherPoint.y);
	const w = Math.abs(otherPoint.x - point.x);
	const h = Math.abs(otherPoint.y - point.y);
	return { x, y, w, h };
}

export function positionStyle(rect: Rect): CSSProperties {
	return { left: rect.x, top: rect.y, width: rect.w, height: rect.h };
}

export function bounds(rects: Rect[]): Rect | null {
	if (rects.length === 0) return null;
	const lefts = rects.map((rect) => rect.x);
	const tops = rects.map((rect) => rect.y);
	const rights = rects.map((rect) => rect.x + rect.w);
	const bottoms = rects.map((rect) => rect.y + rect.h);
	const left = Math.min(...lefts);
	const top = Math.min(...tops);
	const right = Math.max(...rights);
	const bottom = Math.max(...bottoms);
	return { x: left, y: top, w: right - left, h: bottom - top };
}

export function setBoxes(nextBoxes: CanvasBox[]): void {
	canvasBoxes = nextBoxes;
}

export function setHost(boxPath: Path, host: HTMLElement | null): void {
	if (host) hosts.set(boxPath, host);
	else hosts.delete(boxPath);
}

export function elementFor(path: Path): Element | null {
	const canvasBox = boxFor(path);
	if (!canvasBox) return null;
	const host = hosts.get(canvasBox.boxPath);
	return host?.querySelector(`[data-node="${path}"]`) ?? null;
}

export function nodeCanvasRect(path: Path): Rect | null {
	const canvasBox = boxFor(path);
	if (!canvasBox) return null;
	if (path === canvasBox.boxPath) return { x: canvasBox.x, y: canvasBox.y, w: canvasBox.w, h: canvasBox.h };
	const element = elementFor(path);
	const host = hosts.get(canvasBox.boxPath);
	if (!element || !host) return null;
	const screenRect = element.getBoundingClientRect();
	if (screenRect.width === 0 && screenRect.height === 0) return null;
	const hostScreenRect = host.getBoundingClientRect();
	const zoom = hostScreenRect.width / canvasBox.w;
	const toCanvasLength = (screenLength: number) => {
		const hundredths = Math.round((screenLength / zoom) * 100);
		return hundredths / 100;
	};
	const x = canvasBox.x + toCanvasLength(screenRect.left - hostScreenRect.left);
	const y = canvasBox.y + toCanvasLength(screenRect.top - hostScreenRect.top);
	const w = toCanvasLength(screenRect.width);
	const h = toCanvasLength(screenRect.height);
	return { x, y, w, h };
}

/** The deepest node with a path under a canvas point, or null. */
export function nodeAtPoint(point: Point): { path: Path; canvasBox: CanvasBox } | null {
	const hitBoxes = canvasBoxes.filter((canvasBox) => containsPoint(canvasBox, point));
	const canvasBox = hitBoxes.at(-1);
	if (!canvasBox) return null;
	const element = elementAtPoint(canvasBox, point);
	// A locked layer is not picked on the canvas: its nearest unlocked parent is.
	let nodeElement = element?.closest("[data-node]") ?? null;
	while (nodeElement) {
		const lockedElement = nodeElement.closest("[data-locked]");
		if (!lockedElement) break;
		nodeElement = lockedElement.parentElement?.closest("[data-node]") ?? null;
	}
	return { path: nodeElement?.getAttribute("data-node") ?? canvasBox.boxPath, canvasBox };
}

function boxFor(path: Path): CanvasBox | undefined {
	let deepestBox: CanvasBox | undefined;
	for (const canvasBox of canvasBoxes) {
		const holdsPath = isWithin(path, canvasBox.boxPath) || canvasBox.extraRootPaths?.some((rootPath) => isWithin(path, rootPath));
		if (!holdsPath) continue;
		if (!deepestBox || canvasBox.boxPath.length > deepestBox.boxPath.length) deepestBox = canvasBox;
	}
	return deepestBox;
}

function elementAtPoint(canvasBox: CanvasBox, point: Point): Element | null {
	const host = hosts.get(canvasBox.boxPath);
	if (!host) return null;
	const hostRect = host.getBoundingClientRect();
	const zoom = hostRect.width / canvasBox.w;
	const screenX = hostRect.left + (point.x - canvasBox.x) * zoom;
	const screenY = hostRect.top + (point.y - canvasBox.y) * zoom;
	const element = host.ownerDocument.elementFromPoint(screenX, screenY);
	return element && host.contains(element) ? element : null;
}

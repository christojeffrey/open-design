import { type Rect, containsRect } from "../boxes";

export type Measure = { x1: number; y1: number; x2: number; y2: number; label: number };

export function measureLines(rect: Rect, otherRect: Rect): Measure[] {
	if (containsRect(otherRect, rect) || containsRect(rect, otherRect)) {
		const [inner, outer] = containsRect(otherRect, rect) ? [rect, otherRect] : [otherRect, rect];
		const centerY = inner.y + inner.h / 2;
		const centerX = inner.x + inner.w / 2;
		return [
			{ x1: outer.x, y1: centerY, x2: inner.x, y2: centerY, label: inner.x - outer.x },
			{ x1: inner.x + inner.w, y1: centerY, x2: outer.x + outer.w, y2: centerY, label: outer.x + outer.w - inner.x - inner.w },
			{ x1: centerX, y1: outer.y, x2: centerX, y2: inner.y, label: inner.y - outer.y },
			{ x1: centerX, y1: inner.y + inner.h, x2: centerX, y2: outer.y + outer.h, label: outer.y + outer.h - inner.y - inner.h },
		].filter((line) => line.label > 0.5);
	}
	const lines: Measure[] = [];
	const top = Math.max(rect.y, otherRect.y);
	const bottom = Math.min(rect.y + rect.h, otherRect.y + otherRect.h);
	const centerY = top < bottom ? (top + bottom) / 2 : rect.y + rect.h / 2;
	if (rect.x + rect.w <= otherRect.x) lines.push({ x1: rect.x + rect.w, y1: centerY, x2: otherRect.x, y2: centerY, label: otherRect.x - rect.x - rect.w });
	else if (otherRect.x + otherRect.w <= rect.x) lines.push({ x1: otherRect.x + otherRect.w, y1: centerY, x2: rect.x, y2: centerY, label: rect.x - otherRect.x - otherRect.w });
	const left = Math.max(rect.x, otherRect.x);
	const right = Math.min(rect.x + rect.w, otherRect.x + otherRect.w);
	const centerX = left < right ? (left + right) / 2 : rect.x + rect.w / 2;
	if (rect.y + rect.h <= otherRect.y) lines.push({ x1: centerX, y1: rect.y + rect.h, x2: centerX, y2: otherRect.y, label: otherRect.y - rect.y - rect.h });
	else if (otherRect.y + otherRect.h <= rect.y) lines.push({ x1: centerX, y1: otherRect.y + otherRect.h, x2: centerX, y2: rect.y, label: rect.y - otherRect.y - otherRect.h });
	return lines;
}

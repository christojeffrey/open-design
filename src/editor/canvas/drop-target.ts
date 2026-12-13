/** Where a layer that is dragged over a frame would go. */
import { type Path, childPath, elements, parentPath } from "../../core/parse";
import type { Page } from "../../core/project";
import { canHaveChildren, pageNode } from "../actions";
import { type Rect, elementFor, worldRect } from "../boxes";

export type Drop = { parent: Path; index: number; line: Rect };

/** The child index of `parent` that a point falls before, along the flow direction of the parent. */
function indexAt(page: Page | undefined, parent: Path, point: { x: number; y: number }): { index: number; row: boolean; rects: (Rect | null)[] } {
	const parentNode = pageNode(parent, page);
	const parentElement = elementFor(parent);
	const style = parentElement?.ownerDocument.defaultView?.getComputedStyle(parentElement);
	const row = !!style && style.display.includes("flex") && style.flexDirection.startsWith("row");
	const rects = parentNode ? elements(parentNode.children).map((_, index) => worldRect(childPath(parent, index))) : [];
	const before = rects.findIndex((rect) => rect !== null && (row ? point.x < rect.x + rect.w / 2 : point.y < rect.y + rect.h / 2));
	return { index: before === -1 ? rects.length : before, row, rects };
}

/** The innermost layer at or above `path` that takes new layers, with the index for a point. */
export function containerOf(page: Page | undefined, path: Path, point: { x: number; y: number }): { parent: Path; index: number } | null {
	for (let ancestor: Path | null = path; ancestor !== null; ancestor = parentPath(ancestor)) {
		const node = pageNode(ancestor, page);
		if (node && canHaveChildren(node) && node.tag !== "Section") return { parent: ancestor, index: indexAt(page, ancestor, point).index };
	}
	return null;
}

/** Where a layer dragged to this point goes among its siblings, with the line that shows the place. */
export function reorderDrop(page: Page | undefined, path: Path, point: { x: number; y: number }, lineWidth: number): Drop | null {
	const parent = parentPath(path);
	if (!parent) return null;
	const { index, row, rects } = indexAt(page, parent, point);
	const sibling = rects[Math.min(index, rects.length - 1)];
	if (!sibling) return null;
	const before = index < rects.length;
	const half = lineWidth / 2;
	const line: Rect = row
		? { x: before ? sibling.x - half : sibling.x + sibling.w - half, y: sibling.y, w: lineWidth, h: sibling.h }
		: { x: sibling.x, y: before ? sibling.y - half : sibling.y + sibling.h - half, w: sibling.w, h: lineWidth };
	return { parent, index, line };
}

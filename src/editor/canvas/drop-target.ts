import { getDefaultStore } from "jotai";
import type { Point } from "../../core/geometry";
import { type InsertTarget, type Path, childPath, elements, parentPath } from "../../core/parse";
import type { Page } from "../../core/project";
import { canHaveChildren } from "../../core/render";
import { nodeAtPath } from "../actions";
import { type Rect, elementFor, nodeCanvasRect } from "../boxes";
import { projectAtom } from "../project.atoms";

export type Drop = InsertTarget & { line: Rect };

/** The innermost layer at or above `path` that takes new layers, with the index for a point. */
export function insertTargetAt(page: Page | undefined, path: Path, point: Point): InsertTarget | null {
	for (let ancestor: Path | null = path; ancestor !== null; ancestor = parentPath(ancestor)) {
		const node = nodeAtPath(ancestor, page);
		const { components } = getDefaultStore().get(projectAtom);
		if (node && canHaveChildren(node, components) && node.tag !== "Section") {
			const { index } = dropPosition(page, ancestor, point);
			return { parent: ancestor, index };
		}
	}
	return null;
}

export function reorderDrop(page: Page | undefined, path: Path, point: Point, lineWidth: number): Drop | null {
	const parent = parentPath(path);
	if (!parent) return null;
	const { index, isRow, childRects } = dropPosition(page, parent, point);
	const siblingIndex = Math.min(index, childRects.length - 1);
	const sibling = childRects[siblingIndex];
	if (!sibling) return null;
	const isBefore = index < childRects.length;
	const half = lineWidth / 2;
	const line: Rect = isRow
		? { x: isBefore ? sibling.x - half : sibling.x + sibling.w - half, y: sibling.y, w: lineWidth, h: sibling.h }
		: { x: sibling.x, y: isBefore ? sibling.y - half : sibling.y + sibling.h - half, w: sibling.w, h: lineWidth };
	return { parent, index, line };
}

/** The child index of `parent` that a point falls before: by x in a flex row, else by y. */
function dropPosition(page: Page | undefined, parent: Path, point: Point): { index: number; isRow: boolean; childRects: (Rect | null)[] } {
	const parentNode = nodeAtPath(parent, page);
	const parentElement = elementFor(parent);
	const style = parentElement?.ownerDocument.defaultView?.getComputedStyle(parentElement);
	const isRow = !!style && style.display.includes("flex") && style.flexDirection.startsWith("row");
	const children = parentNode ? elements(parentNode.children) : [];
	const childRects = children.map((_, index) => {
		const path = childPath(parent, index);
		return nodeCanvasRect(path);
	});
	const before = childRects.findIndex((rect) => rect !== null && (isRow ? point.x < rect.x + rect.w / 2 : point.y < rect.y + rect.h / 2));
	return { index: before === -1 ? childRects.length : before, isRow, childRects };
}

import { getDefaultStore } from "jotai";
import { applyToEach, setAttribute, setAttributes } from "../core/edit";
import type { Offset } from "../core/geometry";
import type { ElementNode, Path } from "../core/parse";
import { isPositioned, nodeAtPath, nodePosition, topSelectedPaths } from "./actions";
import { type Rect, bounds, nodeCanvasRect } from "./boxes";
import { edit } from "./page-edits";
import { currentPageAtom } from "./project.atoms";
import { toast } from "./ui.atoms";

export type AlignEdge = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";

type PositionedNode = { path: Path; rect: Rect; node: ElementNode };

const store = getDefaultStore();

export function alignSelection(edge: AlignEdge): void {
	const positionedNodes = positionedSelection();
	const rects = positionedNodes.map((positionedNode) => positionedNode.rect);
	const allBounds = bounds(rects);
	if (positionedNodes.length < 2 || !allBounds) return toast("Select 2 or more frames to align", "error");
	edit((text) =>
		applyToEach(text, positionedNodes, (edited, { path, rect, node }) => {
			const { x, y } = nodePosition(path, node);
			const { dx, dy } = alignOffset(edge, rect, allBounds);
			const alignedX = Math.round(x + dx);
			const alignedY = Math.round(y + dy);
			return setAttributes(edited, path, { x: alignedX, y: alignedY });
		}),
	);
}

export function distributeSelection(axis: "x" | "y"): void {
	const positionedNodes = positionedSelection().sort((first, second) => first.rect[axis] - second.rect[axis]);
	if (positionedNodes.length < 3) return toast("Select 3 or more frames to distribute", "error");
	const sizeKey = axis === "x" ? "w" : "h";
	const firstRect = positionedNodes[0].rect;
	const lastRect = positionedNodes[positionedNodes.length - 1].rect;
	const totalSize = positionedNodes.reduce((sum, positionedNode) => sum + positionedNode.rect[sizeKey], 0);
	const gap = (lastRect[axis] + lastRect[sizeKey] - firstRect[axis] - totalSize) / (positionedNodes.length - 1);
	edit((text) => {
		let nextStart = firstRect[axis];
		return applyToEach(text, positionedNodes, (edited, { path, rect, node }) => {
			const position = nodePosition(path, node);
			const coordinate = Math.round(position[axis] + nextStart - rect[axis]);
			nextStart += rect[sizeKey] + gap;
			return setAttribute(edited, path, axis, coordinate);
		});
	});
}

function positionedSelection(): PositionedNode[] {
	const page = store.get(currentPageAtom);
	return topSelectedPaths()
		.map((path) => ({ path, rect: nodeCanvasRect(path), node: nodeAtPath(path, page) }))
		.filter((candidate): candidate is PositionedNode => !!candidate.rect && isPositioned(candidate.node));
}

function alignOffset(edge: AlignEdge, rect: Rect, allBounds: Rect): Offset {
	const dx = edge === "left" ? allBounds.x - rect.x : edge === "right" ? allBounds.x + allBounds.w - rect.x - rect.w : edge === "hcenter" ? allBounds.x + allBounds.w / 2 - rect.x - rect.w / 2 : 0;
	const dy = edge === "top" ? allBounds.y - rect.y : edge === "bottom" ? allBounds.y + allBounds.h - rect.y - rect.h : edge === "vcenter" ? allBounds.y + allBounds.h / 2 - rect.y - rect.h / 2 : 0;
	return { dx, dy };
}

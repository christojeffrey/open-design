import type { CSSProperties } from "react";
import type { Point } from "../../core/geometry";
import { type Path, isComponentTag } from "../../core/parse";
import type { Page } from "../../core/project";
import { isPositioned, nodeAtPath } from "../actions";
import type { Rect } from "../boxes";
import type { Drag } from "./canvas.types";
import { COMMENT_CURSOR } from "../comments";
import type { View } from "../project.atoms";
import type { Tool } from "../ui.atoms";

export function screenToCanvas(screen: Point, canvasCorner: Point, view: View): Point {
	return { x: (screen.x - canvasCorner.x - view.x) / view.zoom, y: (screen.y - canvasCorner.y - view.y) / view.zoom };
}

export function canvasToScreen(rect: Rect, view: View): Rect {
	return { x: rect.x * view.zoom + view.x, y: rect.y * view.zoom + view.y, w: rect.w * view.zoom, h: rect.h * view.zoom };
}

export function dotGridStyle(view: View): CSSProperties {
	let gridStep = 8;
	while (gridStep * view.zoom < 10) gridStep *= 2;
	const dot = gridStep * view.zoom;
	return {
		backgroundImage: "radial-gradient(circle, rgb(0 0 0 / 0.18) 1px, transparent 1.3px)",
		backgroundSize: `${dot}px ${dot}px`,
		backgroundPosition: `${view.x - dot / 2}px ${view.y - dot / 2}px`,
	};
}

export function canvasCursor(drag: Drag | null, spaceHeld: boolean, tool: Tool): string | undefined {
	if (drag?.kind === "pan") return "grabbing";
	if (spaceHeld || tool === "hand") return "grab";
	if (tool === "comment") return COMMENT_CURSOR;
	return tool !== "move" ? "crosshair" : undefined;
}

export function componentClassSuffix(path: Path | null, page: Page | undefined): string {
	const node = nodeAtPath(path, page);
	if (!node) return "";
	const isComponent = node.tag === "Component" || (isComponentTag(node.tag) && !isPositioned(node) && node.tag !== "Icon");
	return isComponent ? " comp" : "";
}

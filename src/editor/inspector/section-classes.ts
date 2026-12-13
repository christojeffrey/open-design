import { type Axis, type PropertyId, readProperty, spacingClass, writeProperties, writeProperty } from "../../core/classes";
import { nodeClasses } from "../../core/edit";
import { type ElementNode, type Path, elementText, isComponentTag, parentPath } from "../../core/parse";
import { nodeAtPath } from "../actions";

export type LayoutKind = "block" | "row" | "col" | "grid";

export const ALIGNMENTS = ["start", "center", "end"] as const;
export type Alignment = (typeof ALIGNMENTS)[number];

const TEXT_TAGS = new Set(["p", "span", "h1", "h2", "h3", "h4", "h5", "h6", "label", "a", "button", "li", "td", "th", "strong", "em", "small", "Text"]);
const LAYOUT_PROPERTIES: PropertyId[] = ["display", "direction", "wrap", "align", "justify", "gap", "gridCols"];
const TEXT_PROPERTIES: PropertyId[] = ["fontSize", "fontWeight", "textAlign", "leading", "tracking", "textStyle", "textColor"];

/** A layer shows the Typography section when it holds text or already sets a text property for its children. */
export function showsTypography(node: ElementNode): boolean {
	const classes = nodeClasses(node);
	return TEXT_TAGS.has(node.tag) || isComponentTag(node.tag) || !!elementText(node)?.trim() || TEXT_PROPERTIES.some((id) => readProperty(classes, id) !== undefined);
}

export function fillClass(axis: Axis, paths: Path[]): string {
	const path = paths.length === 1 ? parentPath(paths[0]) : null;
	const parentNode = nodeAtPath(path);
	const parentClasses = parentNode ? nodeClasses(parentNode) : [];
	const isRow = readProperty(parentClasses, "display")?.endsWith("flex") && !readProperty(parentClasses, "direction")?.startsWith("flex-col");
	return axis === "width" && isRow ? "flex-1" : axis === "width" ? "w-full" : "h-full";
}

/** The number in a class such as `grid-cols-3`. */
export function readClassNumber(classes: string[], id: PropertyId, pattern: RegExp, fallback: number): number {
	const className = readProperty(classes, id) ?? "";
	const digits = pattern.exec(className)?.[1];
	return Number(digits ?? fallback);
}

export function readLayoutKind(classes: string[]): LayoutKind {
	const display = readProperty(classes, "display");
	if (display === "grid") return "grid";
	if (display === "flex" || display === "inline-flex") return readProperty(classes, "direction")?.startsWith("flex-col") ? "col" : "row";
	return "block";
}

export function withLayoutKind(classes: string[], layoutKind: LayoutKind): string[] {
	if (layoutKind === "block") {
		const removals = LAYOUT_PROPERTIES.map((id): [PropertyId, null] => [id, null]);
		return writeProperties(classes, removals);
	}
	if (layoutKind === "grid") {
		const gridColumns = readProperty(classes, "gridCols") ?? "grid-cols-2";
		return writeProperties(classes, [["display", "grid"], ["direction", null], ["wrap", null], ["gridCols", gridColumns]]);
	}
	const display = readProperty(classes, "display") === "inline-flex" ? "inline-flex" : "flex";
	const direction = layoutKind === "col" ? "flex-col" : null;
	return writeProperties(classes, [["display", display], ["direction", direction], ["gridCols", null]]);
}

export function readAlignment(className: string | undefined): Alignment | null {
	const dashIndex = className?.indexOf("-") ?? -1;
	const value = className?.slice(dashIndex + 1);
	return ALIGNMENTS.find((alignment) => alignment === value) ?? null;
}

export function withAlignment(classes: string[], { mainAt, crossAt, hasSpaceBetween }: { mainAt: Alignment; crossAt: Alignment; hasSpaceBetween: boolean }): string[] {
	const aligned = writeProperty(classes, "align", `items-${crossAt}`);
	return hasSpaceBetween ? aligned : writeProperty(aligned, "justify", mainAt === "start" ? null : `justify-${mainAt}`);
}

/** Equal values write one `p-*`; different values write `px-*` and `py-*`. */
export function withPadding(classes: string[], horizontalPx: number, verticalPx: number): string[] {
	const cleared = writeProperties(classes, [["padding", null], ["paddingX", null], ["paddingY", null]]);
	if (horizontalPx === verticalPx) {
		const paddingClass = horizontalPx ? spacingClass("p", horizontalPx) : null;
		return writeProperty(cleared, "padding", paddingClass);
	}
	const horizontal = horizontalPx ? spacingClass("px", horizontalPx) : null;
	const vertical = verticalPx ? spacingClass("py", verticalPx) : null;
	return writeProperties(cleared, [["paddingX", horizontal], ["paddingY", vertical]]);
}

export function withBorderSides(classes: string[], sides: string): string[] {
	if (!sides) return writeProperties(classes, [["borderWidth", null], ["borderColor", null]]);
	const classesWithColor = readProperty(classes, "borderColor") ? classes : writeProperty(classes, "borderColor", "border-border");
	return writeProperty(classesWithColor, "borderWidth", sides);
}

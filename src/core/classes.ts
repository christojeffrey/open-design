/**
 * Tailwind classes as design properties. Each property owns the classes that its pattern matches;
 * setting it replaces those classes and keeps the order of the others.
 * Classes with a variant prefix (hover:, md:, dark:) are never matched.
 */

const TEXT_SIZES = "xs|sm|base|lg|xl|[2-9]xl";
const ARBITRARY = "\\[[^\\]]+\\]";
const SPACING = `(\\d+(\\.\\d+)?|px|${ARBITRARY})`;

const PROPERTY_IDS = [
	"display",
	"direction",
	"wrap",
	"align",
	"justify",
	"gap",
	"padding",
	"paddingX",
	"paddingY",
	"width",
	"height",
	"fill",
	"textColor",
	"fontSize",
	"fontWeight",
	"textAlign",
	"leading",
	"tracking",
	"textStyle",
	"borderWidth",
	"borderColor",
	"radius",
	"shadow",
	"opacity",
	"position",
	"overflow",
	"gridCols",
] as const;

export type PropertyId = (typeof PROPERTY_IDS)[number];

const PATTERNS: Record<PropertyId, RegExp> = {
	display: /^(flex|grid|block|inline-flex|inline-block|inline|hidden|contents)$/,
	direction: /^flex-(row|col)(-reverse)?$/,
	wrap: /^flex-(wrap|nowrap|wrap-reverse)$/,
	align: /^items-(start|end|center|baseline|stretch)$/,
	justify: /^justify-(start|end|center|between|around|evenly|stretch)$/,
	gap: new RegExp(`^gap-${SPACING}$`),
	padding: new RegExp(`^p-${SPACING}$`),
	paddingX: new RegExp(`^px-${SPACING}$`),
	paddingY: new RegExp(`^py-${SPACING}$`),
	width: new RegExp(`^(w-(\\d+(\\.\\d+)?|px|full|fit|auto|screen|min|max|\\d+/\\d+|${ARBITRARY})|flex-1|grow|flex-auto)$`),
	height: new RegExp(`^h-(\\d+(\\.\\d+)?|px|full|fit|auto|screen|min|max|${ARBITRARY})$`),
	fill: new RegExp(`^bg-(?!clip-|gradient|none$|cover$|contain$|center$|fixed$|repeat|no-repeat|origin-|blend-)([\\w./-]+|${ARBITRARY})$`),
	textColor: /^text-(.+)$/,
	fontSize: new RegExp(`^text-(${TEXT_SIZES}|\\[\\d+(\\.\\d+)?(px|rem)\\])$`),
	fontWeight: /^font-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black)$/,
	textAlign: /^text-(left|center|right|justify)$/,
	leading: new RegExp(`^leading-(none|tight|snug|normal|relaxed|loose|\\d+|${ARBITRARY})$`),
	tracking: new RegExp(`^tracking-(tighter|tight|normal|wide|wider|widest|${ARBITRARY})$`),
	textStyle: /^type-[\w-]+$/,
	borderWidth: /^border(-(0|2|4|8|x|y|t|b|l|r))?$/,
	borderColor: new RegExp(`^border-(?!(0|2|4|8|x|y|t|b|l|r|solid|dashed|dotted|double|none|collapse|separate|spacing)(-|$))([\\w./-]+|${ARBITRARY})$`),
	radius: new RegExp(`^rounded(-(none|xs|sm|md|lg|xl|2xl|3xl|4xl|full|${ARBITRARY}))?$`),
	shadow: /^shadow(-(2xs|xs|sm|md|lg|xl|2xl|none|inner))?$/,
	opacity: /^opacity-\d+$/,
	position: /^(static|relative|absolute|fixed|sticky)$/,
	overflow: /^overflow-(auto|hidden|visible|scroll|clip)$/,
	gridCols: /^grid-cols-(\d+|none|subgrid)$/,
};

function hasVariantPrefix(className: string): boolean {
	return /^[^[]*:/.test(className.replace(/\[[^\]]*\]/g, "[]"));
}

const TEXT_NOT_COLOR = new RegExp(`^text-(?:${TEXT_SIZES}|left|center|right|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip)$`);

function propertyMatcher(id: PropertyId): (className: string) => boolean {
	const pattern = PATTERNS[id];
	if (id === "textColor") {
		return (className) => !hasVariantPrefix(className) && pattern.test(className) && !TEXT_NOT_COLOR.test(className) && !PATTERNS.fontSize.test(className);
	}
	return (className) => !hasVariantPrefix(className) && pattern.test(className);
}

export function readProperty(classes: string[], id: PropertyId): string | undefined {
	return classes.find(propertyMatcher(id));
}

/** Replaces the property's classes with `value` (null removes them). */
export function writeProperty(classes: string[], id: PropertyId, value: string | null): string[] {
	const matches = propertyMatcher(id);
	const index = classes.findIndex(matches);
	const kept = classes.filter((className) => !matches(className));
	if (!value) return kept;
	const at = index < 0 ? kept.length : index;
	kept.splice(at, 0, ...value.split(/\s+/).filter(Boolean));
	return kept;
}

/** Writes several properties in order. */
export function writeProperties(classes: string[], changes: [PropertyId, string | null][]): string[] {
	return changes.reduce((written, [id, value]) => writeProperty(written, id, value), classes);
}

/** The classes that no property owns, in their order: classes with a variant prefix and classes that no pattern matches. */
export function otherClasses(classes: string[]): string[] {
	return classes.filter((className) => !PROPERTY_IDS.some((id) => propertyMatcher(id)(className)));
}

// ── Spacing values ──────────────────────────────────────────────

/** `gap-4` → 16, `gap-[12px]` → 12, `gap-px` → 1. */
export function spacingPx(className: string | undefined): number | null {
	if (!className) return null;
	const value = className.slice(className.indexOf("-") + 1);
	if (value === "px") return 1;
	const arbitrary = /^\[(\d+(\.\d+)?)px\]$/.exec(value);
	if (arbitrary) return Number(arbitrary[1]);
	if (/^\d+(\.\d+)?$/.test(value)) return Number(value) * 4;
	return null;
}

/** 16 with prefix "gap" → `gap-4`; 13 → `gap-[13px]`. */
export function spacingClass(prefix: string, px: number): string {
	if (px === 1) return `${prefix}-px`;
	const steps = px / 4;
	if (Number.isInteger(steps * 2)) return `${prefix}-${steps}`;
	return `${prefix}-[${Math.round(px * 100) / 100}px]`;
}

export type SizeMode = { mode: "fixed" | "hug" | "fill" | "auto"; px: number | null; className: string | undefined };

export function readSize(classes: string[], axis: "width" | "height"): SizeMode {
	const className = readProperty(classes, axis);
	if (!className) return { mode: "auto", px: null, className: undefined };
	if (/-(fit)$/.test(className)) return { mode: "hug", px: null, className };
	if (/-(full)$/.test(className) || className === "flex-1" || className === "grow" || className === "flex-auto") return { mode: "fill", px: null, className };
	return { mode: "fixed", px: spacingPx(className), className };
}

export function sizeClass(axis: "width" | "height", mode: SizeMode["mode"], px: number | null): string | null {
	const prefix = axis === "width" ? "w" : "h";
	if (mode === "auto") return null;
	if (mode === "hug") return `${prefix}-fit`;
	if (mode === "fill") return `${prefix}-full`;
	return spacingClass(prefix, Math.max(0, Math.round(px ?? 100)));
}

export const FONT_SIZES = ["xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl"];
export const FONT_WEIGHTS = ["light", "normal", "medium", "semibold", "bold"];
export const RADII = ["none", "xs", "sm", "md", "lg", "xl", "2xl", "3xl", "full"];
export const SHADOWS = ["2xs", "xs", "sm", "md", "lg", "xl", "2xl"];
export const LEADINGS = ["none", "tight", "snug", "normal", "relaxed", "loose"];
export const TRACKINGS = ["tighter", "tight", "normal", "wide", "wider", "widest"];

/** Color name of a fill/text/border class: `bg-primary/50` → { token: "primary", alpha: 50 }. */
export function parseColor(className: string | undefined): { token: string; alpha: number | null } | null {
	if (!className) return null;
	const value = className.slice(className.indexOf("-") + 1);
	const [token, alpha] = value.split("/");
	return { token, alpha: alpha ? Number(alpha) : null };
}

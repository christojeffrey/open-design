/**
 * Tailwind classes as design properties. Each property owns the classes that its pattern matches;
 * setting it replaces those classes and keeps the order of the others.
 * Classes with a variant prefix (hover:, md:, dark:) are never matched.
 */

const SIZES = "xs|sm|base|lg|xl|[2-9]xl";
const ARB = "\\[[^\\]]+\\]";

export const PROPERTY_IDS = [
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

const NOT_COLOR_TEXT = `(?:${SIZES}|left|center|right|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip)$`;

export const PATTERNS: Record<PropertyId, RegExp> = {
	display: /^(flex|grid|block|inline-flex|inline-block|inline|hidden|contents)$/,
	direction: /^flex-(row|col)(-reverse)?$/,
	wrap: /^flex-(wrap|nowrap|wrap-reverse)$/,
	align: /^items-(start|end|center|baseline|stretch)$/,
	justify: /^justify-(start|end|center|between|around|evenly|stretch)$/,
	gap: new RegExp(`^gap-(\\d+(\\.\\d+)?|px|${ARB})$`),
	padding: new RegExp(`^p-(\\d+(\\.\\d+)?|px|${ARB})$`),
	paddingX: new RegExp(`^px-(\\d+(\\.\\d+)?|px|${ARB})$`),
	paddingY: new RegExp(`^py-(\\d+(\\.\\d+)?|px|${ARB})$`),
	width: new RegExp(`^(w-(\\d+(\\.\\d+)?|px|full|fit|auto|screen|min|max|\\d+/\\d+|${ARB})|flex-1|grow|flex-auto)$`),
	height: new RegExp(`^h-(\\d+(\\.\\d+)?|px|full|fit|auto|screen|min|max|${ARB})$`),
	fill: new RegExp(`^bg-(?!clip-|gradient|none$|cover$|contain$|center$|fixed$|repeat|no-repeat|origin-|blend-)([\\w./-]+|${ARB})$`),
	textColor: /^text-(.+)$/,
	fontSize: new RegExp(`^text-(${SIZES}|\\[\\d+(\\.\\d+)?(px|rem)\\])$`),
	fontWeight: /^font-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black)$/,
	textAlign: /^text-(left|center|right|justify)$/,
	leading: new RegExp(`^leading-(none|tight|snug|normal|relaxed|loose|\\d+|${ARB})$`),
	tracking: new RegExp(`^tracking-(tighter|tight|normal|wide|wider|widest|${ARB})$`),
	textStyle: /^type-[\w-]+$/,
	borderWidth: /^border(-(0|2|4|8|x|y|t|b|l|r))?$/,
	borderColor: new RegExp(`^border-(?!(0|2|4|8|x|y|t|b|l|r|solid|dashed|dotted|double|none|collapse|separate|spacing)(-|$))([\\w./-]+|${ARB})$`),
	radius: new RegExp(`^rounded(-(none|xs|sm|md|lg|xl|2xl|3xl|4xl|full|${ARB}))?$`),
	shadow: /^shadow(-(2xs|xs|sm|md|lg|xl|2xl|none|inner))?$/,
	opacity: /^opacity-\d+$/,
	position: /^(static|relative|absolute|fixed|sticky)$/,
	overflow: /^overflow-(auto|hidden|visible|scroll|clip)$/,
	gridCols: /^grid-cols-(\d+|none|subgrid)$/,
};

export function hasPrefix(c: string): boolean {
	return /^[^[]*:/.test(c.replace(/\[[^\]]*\]/g, "[]"));
}

const TEXT_NOT_COLOR = new RegExp(`^text-${NOT_COLOR_TEXT}`);

export function matcher(id: PropertyId): (c: string) => boolean {
	const pattern = PATTERNS[id];
	if (id === "textColor") {
		return (c) => !hasPrefix(c) && pattern.test(c) && !TEXT_NOT_COLOR.test(c) && !PATTERNS.fontSize.test(c);
	}
	return (c) => !hasPrefix(c) && pattern.test(c);
}

/** The first class of a property, or undefined. */
export function read(classes: string[], id: PropertyId): string | undefined {
	return classes.find(matcher(id));
}

/** Replaces the property's classes with `value` (null removes them). */
export function write(classes: string[], id: PropertyId, value: string | null): string[] {
	const match = matcher(id);
	const index = classes.findIndex(match);
	const kept = classes.filter((c) => !match(c));
	if (!value) return kept;
	const at = index < 0 ? kept.length : index;
	kept.splice(at, 0, ...value.split(/\s+/).filter(Boolean));
	return kept;
}

/** The classes that no property owns, in their order: classes with a variant prefix and classes that no pattern matches. */
export function otherClasses(classes: string[]): string[] {
	return classes.filter((c) => !PROPERTY_IDS.some((id) => matcher(id)(c)));
}

// ── Spacing values ──────────────────────────────────────────────

/** `gap-4` → 16, `gap-[12px]` → 12, `gap-px` → 1. */
export function spacingPx(c: string | undefined): number | null {
	if (!c) return null;
	const value = c.slice(c.indexOf("-") + 1);
	if (value === "px") return 1;
	const arb = /^\[(\d+(\.\d+)?)px\]$/.exec(value);
	if (arb) return Number(arb[1]);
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

export function sizeOf(classes: string[], axis: "width" | "height"): SizeMode {
	const c = read(classes, axis);
	if (!c) return { mode: "auto", px: null, className: undefined };
	if (/-(fit)$/.test(c)) return { mode: "hug", px: null, className: c };
	if (/-(full)$/.test(c) || c === "flex-1" || c === "grow" || c === "flex-auto") return { mode: "fill", px: null, className: c };
	return { mode: "fixed", px: spacingPx(c), className: c };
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
export function colorOf(c: string | undefined): { token: string; alpha: number | null } | null {
	if (!c) return null;
	const value = c.slice(c.indexOf("-") + 1);
	const [token, alpha] = value.split("/");
	return { token, alpha: alpha ? Number(alpha) : null };
}

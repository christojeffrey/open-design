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
	"background",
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

const TEXT_NOT_COLOR = new RegExp(`^text-(?:${TEXT_SIZES}|left|center|right|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip)$`);

export type PropertyId = (typeof PROPERTY_IDS)[number];
export type Axis = "width" | "height";
export type SpacingPrefix = "gap" | "p" | "px" | "py" | "w" | "h" | "size";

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
	background: new RegExp(`^bg-(?!clip-|gradient|none$|cover$|contain$|center$|fixed$|repeat|no-repeat|origin-|blend-)([\\w./-]+|${ARBITRARY})$`),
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

export function readProperty(classes: string[], id: PropertyId): string | undefined {
	return classes.find((className) => ownsClass(id, className));
}

export function writeProperty(classes: string[], id: PropertyId, value: string | null): string[] {
	const index = classes.findIndex((className) => ownsClass(id, className));
	const kept = classes.filter((className) => !ownsClass(id, className));
	if (!value) return kept;
	const insertIndex = index < 0 ? kept.length : index;
	const added = value.split(/\s+/).filter(Boolean);
	kept.splice(insertIndex, 0, ...added);
	return kept;
}

export function writeProperties(classes: string[], changes: [PropertyId, string | null][]): string[] {
	return changes.reduce((written, [id, value]) => writeProperty(written, id, value), classes);
}

export function otherClasses(classes: string[]): string[] {
	return classes.filter((className) => !PROPERTY_IDS.some((id) => ownsClass(id, className)));
}

// ── Spacing values ──────────────────────────────────────────────

/** `gap-4` → 16, `gap-[12px]` → 12, `gap-px` → 1. */
export function spacingPx(className: string | undefined): number | null {
	if (!className) return null;
	const value = valueAfterPrefix(className);
	if (value === "px") return 1;
	const arbitrary = /^\[(\d+(\.\d+)?)px\]$/.exec(value);
	if (arbitrary) return Number(arbitrary[1]);
	if (/^\d+(\.\d+)?$/.test(value)) return Number(value) * 4;
	return null;
}

/** 16 with prefix "gap" → `gap-4`; 13 → `gap-[13px]`. */
export function spacingClass(prefix: SpacingPrefix, px: number): string {
	if (px === 1) return `${prefix}-px`;
	const steps = px / 4;
	if (Number.isInteger(steps * 2)) return `${prefix}-${steps}`;
	return `${prefix}-[${Math.round(px * 100) / 100}px]`;
}

export type SizeMode = { mode: "fixed" | "hug" | "fill" | "auto"; px: number | null; className: string | undefined };

export function readSize(classes: string[], axis: Axis): SizeMode {
	const className = readProperty(classes, axis);
	if (!className) return { mode: "auto", px: null, className: undefined };
	if (/-(fit)$/.test(className)) return { mode: "hug", px: null, className };
	if (/-(full)$/.test(className) || className === "flex-1" || className === "grow" || className === "flex-auto") return { mode: "fill", px: null, className };
	return { mode: "fixed", px: spacingPx(className), className };
}

export function sizeClass(axis: Axis, mode: SizeMode["mode"], px: number | null): string | null {
	const prefix = axis === "width" ? "w" : "h";
	if (mode === "auto") return null;
	if (mode === "hug") return `${prefix}-fit`;
	if (mode === "fill") return `${prefix}-full`;
	const wholePx = Math.round(px ?? 100);
	const positivePx = Math.max(0, wholePx);
	return spacingClass(prefix, positivePx);
}

export const FONT_SIZES = ["xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl"] as const;
export const FONT_WEIGHTS = ["light", "normal", "medium", "semibold", "bold"] as const;
export const RADII = ["none", "xs", "sm", "md", "lg", "xl", "2xl", "3xl", "full"] as const;
export const SHADOWS = ["2xs", "xs", "sm", "md", "lg", "xl", "2xl"] as const;
export const LEADINGS = ["none", "tight", "snug", "normal", "relaxed", "loose"] as const;
export const TRACKINGS = ["tighter", "tight", "normal", "wide", "wider", "widest"] as const;

/** Color name of a background/text/border class: `bg-primary/50` → { token: "primary", alpha: 50 }. */
export function readColor(className: string | undefined): { token: string; alpha: number | null } | null {
	if (!className) return null;
	const value = valueAfterPrefix(className);
	const [token, alpha] = value.split("/");
	return { token, alpha: alpha ? Number(alpha) : null };
}

function hasVariantPrefix(className: string): boolean {
	const withoutArbitraryValues = className.replace(/\[[^\]]*\]/g, "[]");
	return /^[^[]*:/.test(withoutArbitraryValues);
}

function ownsClass(id: PropertyId, className: string): boolean {
	if (hasVariantPrefix(className) || !PATTERNS[id].test(className)) return false;
	if (id !== "textColor") return true;
	return !TEXT_NOT_COLOR.test(className) && !PATTERNS.fontSize.test(className);
}

function valueAfterPrefix(className: string): string {
	const dash = className.indexOf("-");
	return className.slice(dash + 1);
}

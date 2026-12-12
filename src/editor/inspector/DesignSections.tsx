import { useMemo, useState } from "react";
import { FONT_SIZES, FONT_WEIGHTS, LEADINGS, type PropertyId, RADII, SHADOWS, type SizeMode, TRACKINGS, otherClasses, readProperty, sizeClass, readSize, spacingClass, spacingPx, writeProperty } from "../../core/classes";
import { nodeClasses, setAttribute, setClasses } from "../../core/edit";
import { type ElementNode, type Path, isComponentTag, parentPath, elementText } from "../../core/parse";
import { LAYER_ATTRIBUTES } from "../../core/render";
import { pageNode } from "../actions";
import { type ColorToken, usePalette } from "../palette";
import { edit, useStore } from "../store";
import { Icon, IconButton, NumberInput, PanelSection, Segmented, TextInput } from "../ui";
import { type Choice, ChoiceField, ColorField, Row, SpacingField, capitalized, editClasses, setOrRemove, setProperty } from "./fields";

const TEXT_TAGS = new Set(["p", "span", "h1", "h2", "h3", "h4", "h5", "h6", "label", "a", "button", "li", "td", "th", "strong", "em", "small", "Text"]);

const LAYOUT_PROPERTIES: PropertyId[] = ["display", "direction", "wrap", "align", "justify", "gap", "gridCols"];
const TEXT_PROPERTIES: PropertyId[] = ["fontSize", "fontWeight", "textAlign", "leading", "tracking", "textStyle", "textColor"];

/** A layer shows the Typography section when it holds text or already sets a text property for its children. */
export function hasText(node: ElementNode): boolean {
	const classes = nodeClasses(node);
	return TEXT_TAGS.has(node.tag) || isComponentTag(node.tag) || !!elementText(node)?.trim() || TEXT_PROPERTIES.some((id) => readProperty(classes, id) !== undefined);
}

const SIZE_MODES: { mode: SizeMode["mode"]; label: string }[] = [
	{ mode: "fixed", label: "Fixed" },
	{ mode: "hug", label: "Hug" },
	{ mode: "fill", label: "Fill" },
	{ mode: "auto", label: "Auto" },
];

/** Fill in the main axis of a flex parent is `flex-1`; otherwise it is `w-full` or `h-full`. */
function fillClass(axis: "width" | "height", paths: Path[]): string {
	const parentNode = paths.length === 1 ? pageNode(parentPath(paths[0])) : undefined;
	const parentClasses = parentNode ? nodeClasses(parentNode) : [];
	const row = readProperty(parentClasses, "display")?.endsWith("flex") && !readProperty(parentClasses, "direction")?.startsWith("flex-col");
	return axis === "width" && row ? "flex-1" : axis === "width" ? "w-full" : "h-full";
}

function SizeField({ axis, classes, paths }: { axis: "width" | "height"; classes: string[]; paths: Path[] }) {
	const size = readSize(classes, axis);
	const letter = axis === "width" ? "W" : "H";
	const setMode = (mode: SizeMode["mode"]) => setProperty(paths, axis, mode === "fill" ? fillClass(axis, paths) : sizeClass(axis, mode, size.px));
	return (
		<div className="size-field" title={size.className ?? `${letter === "W" ? "w" : "h"}-auto`}>
			<NumberInput
				label={letter}
				value={size.mode === "fixed" ? size.px : null}
				placeholder={SIZE_MODES.find((m) => m.mode === size.mode)?.label}
				min={0}
				onCommit={(px) => setProperty(paths, axis, sizeClass(axis, "fixed", px))}
			/>
			<select className="input select compact" aria-label={`${letter} mode`} value={size.mode} onChange={(e) => setMode(SIZE_MODES.find((m) => m.mode === e.target.value)?.mode ?? "auto")}>
				{SIZE_MODES.map((m) => (
					<option key={m.mode} value={m.mode}>
						{m.label}
					</option>
				))}
			</select>
		</div>
	);
}

function SizeSection({ classes, paths }: { classes: string[]; paths: Path[] }) {
	return (
		<PanelSection title="Size" id="size">
			<Row className="two">
				<SizeField axis="width" classes={classes} paths={paths} />
				<SizeField axis="height" classes={classes} paths={paths} />
			</Row>
		</PanelSection>
	);
}

type LayoutKind = "block" | "row" | "col" | "grid";

function layoutKind(classes: string[]): LayoutKind {
	const display = readProperty(classes, "display");
	if (display === "grid") return "grid";
	if (display === "flex" || display === "inline-flex") return readProperty(classes, "direction")?.startsWith("flex-col") ? "col" : "row";
	return "block";
}

function setLayoutKind(paths: Path[], kind: LayoutKind): void {
	editClasses(paths, (c) => {
		if (kind === "block") return LAYOUT_PROPERTIES.reduce((acc, id) => writeProperty(acc, id, null), c);
		if (kind === "grid") return writeProperty(writeProperty(writeProperty(writeProperty(c, "display", "grid"), "direction", null), "wrap", null), "gridCols", readProperty(c, "gridCols") ?? "grid-cols-2");
		const display = readProperty(c, "display") === "inline-flex" ? "inline-flex" : "flex";
		return writeProperty(writeProperty(writeProperty(c, "display", display), "direction", kind === "col" ? "flex-col" : null), "gridCols", null);
	});
}

const ALIGNMENTS = ["start", "center", "end"] as const;
type Alignment = (typeof ALIGNMENTS)[number];

function parseAlignment(className: string | undefined): Alignment | null {
	const value = className?.slice(className.indexOf("-") + 1);
	return ALIGNMENTS.find((alignment) => alignment === value) ?? null;
}

/**
 * The 3×3 grid sets `justify-*` on the main axis and `items-*` on the cross axis.
 * A cell with a small dot is `items-stretch` (the default) or `justify-between`.
 */
function AlignGrid({ classes, paths, column }: { classes: string[]; paths: Path[]; column: boolean }) {
	const justify = readProperty(classes, "justify");
	const between = justify === "justify-between";
	const main = between ? null : (parseAlignment(justify) ?? "start");
	const cross = parseAlignment(readProperty(classes, "align"));
	const pick = (mainAt: Alignment, crossAt: Alignment) =>
		editClasses(paths, (c) => {
			const aligned = writeProperty(c, "align", `items-${crossAt}`);
			return between ? aligned : writeProperty(aligned, "justify", mainAt === "start" ? null : `justify-${mainAt}`);
		});
	const cells = ALIGNMENTS.flatMap((rowAt) => ALIGNMENTS.map((colAt) => ({ mainAt: column ? rowAt : colAt, crossAt: column ? colAt : rowAt })));
	return (
		<div className="align-grid" role="group" aria-label="Alignment">
			{cells.map(({ mainAt, crossAt }) => {
				const mainOn = between || main === mainAt;
				const on = mainOn && cross === crossAt;
				const hint = mainOn && cross === null;
				const target = `items-${crossAt}${between ? " justify-between" : mainAt === "start" ? "" : ` justify-${mainAt}`}`;
				return (
					<button key={`${mainAt}${crossAt}`} type="button" className={on ? "on" : hint ? "hint" : ""} title={target} aria-label={target} aria-pressed={on} onClick={() => pick(mainAt, crossAt)}>
						<span />
					</button>
				);
			})}
		</div>
	);
}

function LayoutSection({ classes, paths }: { classes: string[]; paths: Path[] }) {
	const kind = layoutKind(classes);
	const flex = kind === "row" || kind === "col";
	const wrap = readProperty(classes, "wrap") === "flex-wrap";
	const between = readProperty(classes, "justify") === "justify-between";
	const gridCols = Number(/^grid-cols-(\d+)$/.exec(readProperty(classes, "gridCols") ?? "")?.[1] ?? 0);
	return (
		<PanelSection title="Layout" id="layout">
			<Row>
				<Segmented
					label="Layout"
					value={kind}
					onChange={(next) => setLayoutKind(paths, next)}
					options={[
						{ value: "block", icon: "Square", title: "block (no flex or grid)" },
						{ value: "row", icon: "ArrowRight", title: "flex (flex-row)" },
						{ value: "col", icon: "ArrowDown", title: "flex flex-col" },
						{ value: "grid", icon: "LayoutGrid", title: "grid" },
					]}
				/>
				{flex && (
					<IconButton icon="WrapText" title={wrap ? "flex-wrap: on" : "flex-wrap: off"} active={wrap} onClick={() => setProperty(paths, "wrap", wrap ? null : "flex-wrap")} />
				)}
			</Row>
			{flex && (
				<Row className="align-row">
					<AlignGrid classes={classes} paths={paths} column={kind === "col"} />
					<div className="align-side">
						<SpacingField id="gap" prefix="gap" icon={kind === "col" ? "BetweenVerticalStart" : "BetweenHorizontalStart"} classes={classes} paths={paths} />
						<IconButton
							icon={kind === "col" ? "AlignVerticalSpaceBetween" : "AlignHorizontalSpaceBetween"}
							title={between ? "justify-between: on" : "justify-between: off"}
							active={between}
							onClick={() => setProperty(paths, "justify", between ? null : "justify-between")}
						/>
					</div>
				</Row>
			)}
			{kind === "grid" && (
				<Row className="two">
					<NumberInput label={<Icon name="Columns3" size={12} />} title={readProperty(classes, "gridCols") ?? "grid-cols-none"} value={gridCols} min={1} onCommit={(n) => setProperty(paths, "gridCols", `grid-cols-${n}`)} />
					<SpacingField id="gap" prefix="gap" icon="Grid3x3" classes={classes} paths={paths} />
				</Row>
			)}
			<Row className="two">
				<ChoiceField
					id="position"
					icon="Move"
					title="Position"
					classes={classes}
					paths={paths}
					choices={[
						{ value: "", label: "Static" },
						{ value: "relative", label: "Relative" },
						{ value: "absolute", label: "Absolute" },
						{ value: "fixed", label: "Fixed" },
						{ value: "sticky", label: "Sticky" },
					]}
				/>
			</Row>
		</PanelSection>
	);
}

/** Horizontal and vertical padding. Equal values write one `p-*`; different values write `px-*` and `py-*`. */
function PaddingSection({ classes, paths }: { classes: string[]; paths: Path[] }) {
	const all = spacingPx(readProperty(classes, "padding"));
	const x = spacingPx(readProperty(classes, "paddingX")) ?? all ?? 0;
	const y = spacingPx(readProperty(classes, "paddingY")) ?? all ?? 0;
	const setPadding = (nextX: number, nextY: number) =>
		editClasses(paths, (c) => {
			const cleared = writeProperty(writeProperty(writeProperty(c, "padding", null), "paddingX", null), "paddingY", null);
			if (nextX === nextY) return writeProperty(cleared, "padding", nextX ? spacingClass("p", nextX) : null);
			return writeProperty(writeProperty(cleared, "paddingX", nextX ? spacingClass("px", nextX) : null), "paddingY", nextY ? spacingClass("py", nextY) : null);
		});
	const title = (axis: "paddingX" | "paddingY") => readProperty(classes, axis) ?? readProperty(classes, "padding") ?? `${axis === "paddingX" ? "px" : "py"}-0`;
	return (
		<PanelSection title="Padding" id="padding">
			<Row className="two">
				<NumberInput label={<Icon name="ChevronsLeftRight" size={12} />} title={`Left and right: ${title("paddingX")}`} value={x} min={0} onCommit={(n) => setPadding(n, y)} />
				<NumberInput label={<Icon name="ChevronsUpDown" size={12} />} title={`Top and bottom: ${title("paddingY")}`} value={y} min={0} onCommit={(n) => setPadding(x, n)} />
			</Row>
		</PanelSection>
	);
}

const FONT_SIZE_PX: Record<string, number> = { xs: 12, sm: 14, base: 16, lg: 18, xl: 20, "2xl": 24, "3xl": 30, "4xl": 36, "5xl": 48, "6xl": 60 };
const LEADING_VALUES: Record<string, string> = { none: "1", tight: "1.25", snug: "1.375", normal: "1.5", relaxed: "1.625", loose: "2" };

export function TypographySection({ classes, paths, palette, styles }: { classes: string[]; paths: Path[]; palette: ColorToken[]; styles: string[] }) {
	const textAlign = readProperty(classes, "textAlign");
	return (
		<PanelSection title="Typography" id="text">
			{styles.length > 0 && (
				<ChoiceField id="textStyle" icon="Type" title="Text style" classes={classes} paths={paths} choices={[{ value: "", label: "No text style" }, ...styles.map((s) => ({ value: `type-${s}`, label: s }))]} />
			)}
			<Row className="two">
				<ChoiceField
					id="fontSize"
					icon="ALargeSmall"
					title="Font size"
					classes={classes}
					paths={paths}
					choices={[{ value: "", label: "Inherit" }, ...FONT_SIZES.map((s) => ({ value: `text-${s}`, label: `${FONT_SIZE_PX[s]} · ${s}` }))]}
				/>
				<ChoiceField id="fontWeight" icon="Bold" title="Font weight" classes={classes} paths={paths} choices={[{ value: "", label: "Inherit" }, ...FONT_WEIGHTS.map((w) => ({ value: `font-${w}`, label: capitalized(w) }))]} />
			</Row>
			<Row className="two">
				<ChoiceField
					id="leading"
					icon="UnfoldVertical"
					title="Line height"
					classes={classes}
					paths={paths}
					choices={[{ value: "", label: "Inherit" }, ...LEADINGS.map((l) => ({ value: `leading-${l}`, label: `${LEADING_VALUES[l]} · ${l}` }))]}
				/>
				<ChoiceField id="tracking" icon="UnfoldHorizontal" title="Letter spacing" classes={classes} paths={paths} choices={[{ value: "", label: "Inherit" }, ...TRACKINGS.map((t) => ({ value: `tracking-${t}`, label: capitalized(t) }))]} />
			</Row>
			<Row>
				<Segmented
					label="Text align"
					value={textAlign ?? null}
					onChange={(next) => setProperty(paths, "textAlign", next === textAlign ? null : next)}
					options={[
						{ value: "text-left", icon: "AlignLeft", title: "text-left" },
						{ value: "text-center", icon: "AlignCenter", title: "text-center" },
						{ value: "text-right", icon: "AlignRight", title: "text-right" },
						{ value: "text-justify", icon: "AlignJustify", title: "text-justify" },
					]}
				/>
			</Row>
			<ColorField classes={classes} prefix="text" id="textColor" paths={paths} palette={palette} />
		</PanelSection>
	);
}

function BackgroundSection({ classes, paths, palette }: { classes: string[]; paths: Path[]; palette: ColorToken[] }) {
	const fill = readProperty(classes, "fill");
	return (
		<PanelSection
			title="Background"
			id="fill"
			empty={!fill}
			actions={fill ? <IconButton icon="Minus" title={`Remove ${fill}`} onClick={() => setProperty(paths, "fill", null)} /> : <IconButton icon="Plus" title="Add bg-muted" onClick={() => setProperty(paths, "fill", "bg-muted")} />}
		>
			<ColorField classes={classes} prefix="bg" id="fill" paths={paths} palette={palette} />
		</PanelSection>
	);
}

const BORDER_SIDES: Choice[] = [
	{ value: "", label: "None" },
	{ value: "border", label: "All sides" },
	{ value: "border-t", label: "Top" },
	{ value: "border-b", label: "Bottom" },
	{ value: "border-l", label: "Left" },
	{ value: "border-r", label: "Right" },
	{ value: "border-x", label: "Left and right" },
	{ value: "border-y", label: "Top and bottom" },
];

function BorderSection({ classes, paths, palette }: { classes: string[]; paths: Path[]; palette: ColorToken[] }) {
	const width = readProperty(classes, "borderWidth");
	const pickSides = (value: string) =>
		editClasses(paths, (c) => (value ? writeProperty(readProperty(c, "borderColor") ? c : writeProperty(c, "borderColor", "border-border"), "borderWidth", value) : writeProperty(writeProperty(c, "borderWidth", null), "borderColor", null)));
	return (
		<PanelSection title="Border" id="border">
			<Row className="two">
				<ChoiceField
					id="borderWidth"
					icon="Square"
					title="Border"
					classes={classes}
					paths={paths}
					onPick={pickSides}
					choices={[...BORDER_SIDES, { value: "border-2", label: "All · 2px" }, { value: "border-4", label: "All · 4px" }]}
				/>
				<ChoiceField
					id="radius"
					icon="SquareRoundCorner"
					title="Corner radius"
					classes={classes}
					paths={paths}
					choices={[{ value: "", label: "Square" }, { value: "rounded", label: "Rounded" }, ...RADII.filter((r) => r !== "none").map((r) => ({ value: `rounded-${r}`, label: r === "full" ? "Full" : r }))]}
				/>
			</Row>
			{width && <ColorField classes={classes} prefix="border" id="borderColor" paths={paths} palette={palette} />}
		</PanelSection>
	);
}

function EffectsSection({ classes, paths }: { classes: string[]; paths: Path[] }) {
	const opacity = Number(/^opacity-(\d+)$/.exec(readProperty(classes, "opacity") ?? "")?.[1] ?? 100);
	return (
		<PanelSection title="Effects" id="effects">
			<Row className="two">
				<NumberInput
					label={<Icon name="Blend" size={12} />}
					title={readProperty(classes, "opacity") ?? "opacity-100"}
					value={opacity}
					min={0}
					suffix="%"
					onCommit={(n) => setProperty(paths, "opacity", n >= 100 ? null : `opacity-${Math.round(n)}`)}
				/>
				<ChoiceField id="shadow" icon="Layers" title="Shadow" classes={classes} paths={paths} choices={[{ value: "", label: "No shadow" }, { value: "shadow", label: "Shadow" }, ...SHADOWS.map((s) => ({ value: `shadow-${s}`, label: `Shadow ${s}` }))]} />
			</Row>
			<Row className="two">
				<ChoiceField
					id="overflow"
					icon="Crop"
					title="Overflow"
					classes={classes}
					paths={paths}
					choices={[
						{ value: "", label: "Visible" },
						{ value: "overflow-hidden", label: "Clip" },
						{ value: "overflow-auto", label: "Scroll when needed" },
						{ value: "overflow-scroll", label: "Always scroll" },
					]}
				/>
			</Row>
		</PanelSection>
	);
}

/** Class chips with an input to add more. `shown` are the chips; the edit keeps every other class of the layer. */
export function ClassList({ path, classes, shown, title, id }: { path: Path; classes: string[]; shown: string[]; title: string; id: string }) {
	const [adding, setAdding] = useState("");
	const commit = (next: string[]) => edit((text) => setClasses(text, path, next));
	return (
		<PanelSection title={`${title}${shown.length ? ` · ${shown.length}` : ""}`} id={id}>
			<div className="chips">
				{shown.map((c, i) => (
					<span key={`${c}${i}`} className="chip">
						{c}
						<button type="button" title={`Remove ${c}`} aria-label={`Remove ${c}`} onClick={() => commit(classes.filter((other) => other !== c))}>
							<Icon name="X" size={10} />
						</button>
					</span>
				))}
				<input
					className="chip-input"
					placeholder="Add class…"
					aria-label="Add a class"
					value={adding}
					onChange={(e) => setAdding(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === "Enter" && adding.trim()) {
							commit([...classes, ...adding.trim().split(/\s+/).filter((c) => !classes.includes(c))]);
							setAdding("");
						}
					}}
				/>
			</div>
		</PanelSection>
	);
}

/** The classes that no section owns, such as `hover:bg-muted` or `truncate`. */
export function OtherClasses({ path, classes }: { path: Path; classes: string[] }) {
	return <ClassList path={path} classes={classes} shown={otherClasses(classes)} title="Other" id="other" />;
}


/** The attributes that a section or a view of the Inspector edits, so the Attributes section leaves them out. */
const ATTRIBUTES_WITH_OWN_CONTROL = new Set([...LAYER_ATTRIBUTES, "id", "x", "y", "w", "h", "theme", "grid"]);

export function Attributes({ path, node, skip }: { path: Path; node: ElementNode; skip: Set<string> }) {
	const [name, setName] = useState("");
	const attributes = node.attributes.filter((a) => !skip.has(a.name) && !ATTRIBUTES_WITH_OWN_CONTROL.has(a.name));
	return (
		<PanelSection title="Attributes" id="attrs" defaultOpen={false}>
			{attributes.map((a) => (
				<Row key={a.name} className="attribute-row">
					<span className="attribute-name mono">{a.name}</span>
					<TextInput label={a.name} value={a.value === true ? "" : String(a.value)} onCommit={(v) => setOrRemove(path, a.name, v === "" ? true : v)} />
					<IconButton icon="X" title={`Remove ${a.name}`} onClick={() => setOrRemove(path, a.name, null)} />
				</Row>
			))}
			<input
				className="input mono"
				placeholder="Add attribute name…"
				aria-label="Add an attribute"
				value={name}
				onChange={(e) => setName(e.target.value)}
				onKeyDown={(e) => {
					if (e.key === "Enter" && /^[a-zA-Z][\w-]*$/.test(name)) {
						edit((text) => setAttribute(text, path, name, ""));
						setName("");
					}
				}}
			/>
		</PanelSection>
	);
}

export function DesignSections({ paths, node, frame }: { paths: Path[]; node: ElementNode; frame?: boolean }) {
	const palette = usePalette();
	const textStyles = useStore((s) => s.project.system.textStyles);
	const styles = useMemo(() => textStyles.map((t) => t.name), [textStyles]);
	const classes = nodeClasses(node);
	return (
		<>
			{!frame && <SizeSection classes={classes} paths={paths} />}
			{(!isComponentTag(node.tag) || frame) && <LayoutSection classes={classes} paths={paths} />}
			<PaddingSection classes={classes} paths={paths} />
			{hasText(node) && !frame && <TypographySection classes={classes} paths={paths} palette={palette} styles={styles} />}
			<BackgroundSection classes={classes} paths={paths} palette={palette} />
			<BorderSection classes={classes} paths={paths} palette={palette} />
			<EffectsSection classes={classes} paths={paths} />
		</>
	);
}
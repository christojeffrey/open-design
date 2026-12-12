/** The right panel: Design, Prototype and Code tabs for the selection. */
import { ICONS } from "../core/icons";
import { useMemo, useState } from "react";
import {
	FONT_SIZES,
	FONT_WEIGHTS,
	LEADINGS,
	type PropertyId,
	RADII,
	SHADOWS,
	type SizeMode,
	TRACKINGS,
	colorOf,
	otherClasses,
	read,
	sizeClass,
	sizeOf,
	spacingClass,
	spacingPx,
	write,
} from "../core/classes";
import { classesOf, insertNode, nodeSource, removeAttr, removeNode, replaceNode, setAttr, setAttrs, setClasses, setText } from "../core/edit";
import { type AttrValue, type ElementNode, type Path, attrNumber, attrString, childPath, elements, isComponentTag, nodeAt, parentPath, textOf } from "../core/parse";
import { PAGE_SUFFIX, findFrame } from "../core/project";
import { resolveGoto } from "../core/render";
import { SYSTEM_PAGE, VARIABLE_TYPES, type VariableType, modesOf, readSystem, variableType } from "../core/tokens";
import { FRAME_PRESETS, type AlignEdge, addFrame, alignSelection, createComponentFromSelection, distributeSelection, goToMainComponent, groupSelection, isPositioned, startPlay, topSelection } from "./actions";
import { parseGrid } from "./Canvas";
import { goToLine } from "./Layers";
import { type ColorToken, tokenColor, usePalette } from "./palette";
import { addCollection, addMode, addTextStyle, addVariable, importSystem, openSystem, removeMode, setVariable } from "./system";
import { currentPage, edit, select, selectedNode, setPrefs, toast, useStore } from "./store";
import { Icon, IconButton, type IconName, NumberInput, PanelSection, Popover, Segmented, Select, Swatch, TextInput, plural } from "./ui";

// ── Writing ─────────────────────────────────────────────────────

function editClasses(paths: Path[], change: (classes: string[]) => string[]): void {
	const page = currentPage();
	if (!page?.doc) return;
	edit((text) => {
		let next = text;
		for (const p of paths) {
			const node = nodeAt(page.doc!, p);
			if (node) next = setClasses(next, p, change(classesOf(node)));
		}
		return next;
	});
}

function setProperty(paths: Path[], id: PropertyId, value: string | null): void {
	editClasses(paths, (classes) => write(classes, id, value));
}

function setOrRemove(path: Path, name: string, value: AttrValue | null, page?: string) {
	edit((text) => (value === null || value === "" ? removeAttr(text, path, name) : setAttr(text, path, name, value)), page);
}

// ── Small parts ─────────────────────────────────────────────────

function Row({ children, className }: { children: React.ReactNode; className?: string }) {
	return <div className={`row${className ? ` ${className}` : ""}`}>{children}</div>;
}

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
	return (
		<label className="labeled">
			<span>{label}</span>
			{children}
		</label>
	);
}

const options = (values: string[], none = "—") => [{ value: "", label: none }, ...values.map((v) => ({ value: v, label: v }))];

function ColorField({ classes, prefix, id, paths, palette }: { classes: string[]; prefix: string; id: PropertyId; paths: Path[]; palette: ColorToken[] }) {
	const [anchor, setAnchor] = useState<DOMRect | null>(null);
	const current = read(classes, id);
	const color = colorOf(current);
	const swatch = tokenColor(palette, color?.token);
	return (
		<Row className="color-row">
			<button type="button" className="color-btn" onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())} title={current ?? "Pick a color"}>
				<Swatch color={swatch} />
				<span className="color-name">{color ? color.token : id === "textColor" ? "Inherit" : "None"}</span>
			</button>
			<NumberInput
				label={<Icon name="Blend" size={12} />}
				title="Opacity of the color, in %"
				value={color ? (color.alpha ?? 100) : null}
				min={0}
				suffix="%"
				onCommit={(alpha) => color && setProperty(paths, id, `${prefix}-${color.token}${alpha >= 100 ? "" : `/${Math.min(100, alpha)}`}`)}
			/>
			{anchor && (
				<ColorPicker
					anchor={anchor}
					palette={palette}
					current={color?.token}
					onClose={() => setAnchor(null)}
					onPick={(token) => {
						setProperty(paths, id, `${prefix}-${token}${color?.alpha ? `/${color.alpha}` : ""}`);
						setAnchor(null);
					}}
				/>
			)}
		</Row>
	);
}

function ColorPicker({ anchor, palette, current, onPick, onClose }: { anchor: DOMRect; palette: ColorToken[]; current?: string; onPick: (token: string) => void; onClose: () => void }) {
	const [query, setQuery] = useState("");
	const [hex, setHex] = useState("#");
	const list = palette.filter((t) => t.name.includes(query.toLowerCase()));
	return (
		<Popover anchor={anchor} onClose={onClose} width={248}>
			<input className="input" autoFocus placeholder="Search colors…" aria-label="Search colors" value={query} onChange={(e) => setQuery(e.target.value)} />
			<div className="color-list">
				{["white", "black", "transparent"].map((t) => (
					<button key={t} type="button" className={`color-option${current === t ? " on" : ""}`} onClick={() => onPick(t)}>
						<Swatch color={t} />
						{t}
					</button>
				))}
				{list.map((t) => (
					<button key={t.name} type="button" className={`color-option${current === t.name ? " on" : ""}`} onClick={() => onPick(t.name)} title={t.value}>
						<Swatch color={t.value} />
						{t.name}
					</button>
				))}
				{palette.length === 0 && <div className="muted pad">The project CSS has no color tokens.</div>}
			</div>
			<form
				className="row"
				onSubmit={(e) => {
					e.preventDefault();
					if (/^#[0-9a-f]{3,8}$/i.test(hex)) onPick(`[${hex}]`);
				}}
			>
				<input className="input mono" aria-label="Custom hex color" value={hex} onChange={(e) => setHex(e.target.value)} />
				<button type="submit" className="btn">
					Use
				</button>
			</form>
		</Popover>
	);
}

// ── Design sections, written as Tailwind classes ───────────────

const TEXT_TAGS = new Set(["p", "span", "h1", "h2", "h3", "h4", "h5", "h6", "label", "a", "button", "li", "td", "th", "strong", "em", "small", "Text"]);

const LAYOUT_PROPERTIES: PropertyId[] = ["display", "direction", "wrap", "align", "justify", "gap", "gridCols"];
const TEXT_PROPERTIES: PropertyId[] = ["fontSize", "fontWeight", "textAlign", "leading", "tracking", "textStyle", "textColor"];

/** A layer shows the Typography section when it holds text or already sets a text property for its children. */
function hasText(node: ElementNode): boolean {
	const classes = classesOf(node);
	return TEXT_TAGS.has(node.tag) || isComponentTag(node.tag) || !!textOf(node)?.trim() || TEXT_PROPERTIES.some((id) => read(classes, id) !== undefined);
}

/**
 * The design sections show visual controls. Each control writes one Tailwind class, and its tooltip names that class.
 */

/** A pixel field for a spacing class: 16 writes `gap-4`, 13 writes `gap-[13px]`, 0 removes the class. */
function SpacingField({ id, prefix, icon, classes, paths }: { id: PropertyId; prefix: string; icon: IconName; classes: string[]; paths: Path[] }) {
	const current = read(classes, id);
	return (
		<NumberInput
			label={<Icon name={icon} size={12} />}
			title={current ?? `${prefix}-0`}
			value={spacingPx(current) ?? 0}
			min={0}
			onCommit={(px) => setProperty(paths, id, px === 0 ? null : spacingClass(prefix, px))}
		/>
	);
}

type Choice = { value: string; label: string };

/** A select of the classes of one property, with an icon. The first choice is the default and removes the class. */
function ChoiceField({ id, icon, title, choices, classes, paths, onPick }: { id: PropertyId; icon: IconName; title: string; choices: Choice[]; classes: string[]; paths: Path[]; onPick?: (value: string) => void }) {
	const current = read(classes, id) ?? "";
	const list = current && !choices.some((c) => c.value === current) ? [...choices, { value: current, label: current }] : choices;
	return (
		<label className="num" title={`${title}: ${current || choices[0].label}`}>
			<span className="num-label">
				<Icon name={icon} size={12} />
			</span>
			<select className="input select" aria-label={title} value={current} onChange={(e) => (onPick ? onPick(e.target.value) : setProperty(paths, id, e.target.value || null))}>
				{list.map((c) => (
					<option key={c.value} value={c.value}>
						{c.label}
					</option>
				))}
			</select>
		</label>
	);
}

const SIZE_MODES: { mode: SizeMode["mode"]; label: string }[] = [
	{ mode: "fixed", label: "Fixed" },
	{ mode: "hug", label: "Hug" },
	{ mode: "fill", label: "Fill" },
	{ mode: "auto", label: "Auto" },
];

/** Fill in the main axis of a flex parent is `flex-1`; otherwise it is `w-full` or `h-full`. */
function fillClass(axis: "width" | "height", paths: Path[]): string {
	const page = currentPage();
	const parent = page?.doc && paths.length === 1 ? parentPath(paths[0]) : null;
	const parentNode = parent && page?.doc ? nodeAt(page.doc, parent) : undefined;
	const parentClasses = parentNode ? classesOf(parentNode) : [];
	const row = read(parentClasses, "display")?.endsWith("flex") && !read(parentClasses, "direction")?.startsWith("flex-col");
	return axis === "width" && row ? "flex-1" : axis === "width" ? "w-full" : "h-full";
}

function SizeField({ axis, classes, paths }: { axis: "width" | "height"; classes: string[]; paths: Path[] }) {
	const size = sizeOf(classes, axis);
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
	const display = read(classes, "display");
	if (display === "grid") return "grid";
	if (display === "flex" || display === "inline-flex") return read(classes, "direction")?.startsWith("flex-col") ? "col" : "row";
	return "block";
}

function setLayoutKind(paths: Path[], kind: LayoutKind): void {
	editClasses(paths, (c) => {
		if (kind === "block") return LAYOUT_PROPERTIES.reduce((acc, id) => write(acc, id, null), c);
		if (kind === "grid") return write(write(write(write(c, "display", "grid"), "direction", null), "wrap", null), "gridCols", read(c, "gridCols") ?? "grid-cols-2");
		const display = read(c, "display") === "inline-flex" ? "inline-flex" : "flex";
		return write(write(write(c, "display", display), "direction", kind === "col" ? "flex-col" : null), "gridCols", null);
	});
}

const POSITIONS = ["start", "center", "end"] as const;
type Position = (typeof POSITIONS)[number];

function positionOf(c: string | undefined): Position | null {
	const value = c?.slice(c.indexOf("-") + 1);
	return POSITIONS.find((p) => p === value) ?? null;
}

/**
 * The 3×3 grid sets `justify-*` on the main axis and `items-*` on the cross axis.
 * A cell with a small dot is `items-stretch` (the default) or `justify-between`.
 */
function AlignGrid({ classes, paths, column }: { classes: string[]; paths: Path[]; column: boolean }) {
	const justify = read(classes, "justify");
	const between = justify === "justify-between";
	const main = between ? null : (positionOf(justify) ?? "start");
	const cross = positionOf(read(classes, "align"));
	const pick = (mainAt: Position, crossAt: Position) =>
		editClasses(paths, (c) => {
			const aligned = write(c, "align", `items-${crossAt}`);
			return between ? aligned : write(aligned, "justify", mainAt === "start" ? null : `justify-${mainAt}`);
		});
	const cells = POSITIONS.flatMap((rowAt) => POSITIONS.map((colAt) => ({ mainAt: column ? rowAt : colAt, crossAt: column ? colAt : rowAt })));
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
	const wrap = read(classes, "wrap") === "flex-wrap";
	const between = read(classes, "justify") === "justify-between";
	const gridCols = Number(/^grid-cols-(\d+)$/.exec(read(classes, "gridCols") ?? "")?.[1] ?? 0);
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
					<NumberInput label={<Icon name="Columns3" size={12} />} title={read(classes, "gridCols") ?? "grid-cols-none"} value={gridCols} min={1} onCommit={(n) => setProperty(paths, "gridCols", `grid-cols-${n}`)} />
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
	const all = spacingPx(read(classes, "padding"));
	const x = spacingPx(read(classes, "paddingX")) ?? all ?? 0;
	const y = spacingPx(read(classes, "paddingY")) ?? all ?? 0;
	const setPadding = (nextX: number, nextY: number) =>
		editClasses(paths, (c) => {
			const cleared = write(write(write(c, "padding", null), "paddingX", null), "paddingY", null);
			if (nextX === nextY) return write(cleared, "padding", nextX ? spacingClass("p", nextX) : null);
			return write(write(cleared, "paddingX", nextX ? spacingClass("px", nextX) : null), "paddingY", nextY ? spacingClass("py", nextY) : null);
		});
	const title = (axis: "paddingX" | "paddingY") => read(classes, axis) ?? read(classes, "padding") ?? `${axis === "paddingX" ? "px" : "py"}-0`;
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
const capitalized = (word: string) => word[0].toUpperCase() + word.slice(1);

function TypographySection({ classes, paths, palette, styles }: { classes: string[]; paths: Path[]; palette: ColorToken[]; styles: string[] }) {
	const textAlign = read(classes, "textAlign");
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
	const fill = read(classes, "fill");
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
	const width = read(classes, "borderWidth");
	const pickSides = (value: string) =>
		editClasses(paths, (c) => (value ? write(read(c, "borderColor") ? c : write(c, "borderColor", "border-border"), "borderWidth", value) : write(write(c, "borderWidth", null), "borderColor", null)));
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
	const opacity = Number(/^opacity-(\d+)$/.exec(read(classes, "opacity") ?? "")?.[1] ?? 100);
	return (
		<PanelSection title="Effects" id="effects">
			<Row className="two">
				<NumberInput
					label={<Icon name="Blend" size={12} />}
					title={read(classes, "opacity") ?? "opacity-100"}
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
function ClassList({ path, classes, shown, title, id }: { path: Path; classes: string[]; shown: string[]; title: string; id: string }) {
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
function OtherClasses({ path, classes }: { path: Path; classes: string[] }) {
	return <ClassList path={path} classes={classes} shown={otherClasses(classes)} title="Other" id="other" />;
}

const DESIGN_ATTRS = new Set(["class", "goto", "name", "hidden", "locked", "id", "x", "y", "w", "h", "theme", "grid"]);

function Attributes({ path, node, skip }: { path: Path; node: ElementNode; skip: Set<string> }) {
	const [name, setName] = useState("");
	const attrs = node.attrs.filter((a) => !skip.has(a.name) && !DESIGN_ATTRS.has(a.name));
	return (
		<PanelSection title="Attributes" id="attrs" defaultOpen={false}>
			{attrs.map((a) => (
				<Row key={a.name} className="attr-row">
					<span className="attr-name mono">{a.name}</span>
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
						edit((text) => setAttr(text, path, name, ""));
						setName("");
					}
				}}
			/>
		</PanelSection>
	);
}

function DesignSections({ paths, node, frame }: { paths: Path[]; node: ElementNode; frame?: boolean }) {
	const palette = usePalette();
	const textStyles = useStore((s) => s.project.system.textStyles);
	const styles = useMemo(() => textStyles.map((t) => t.name), [textStyles]);
	const classes = classesOf(node);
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

// ── Header ──────────────────────────────────────────────────────

function Header({ icon, title, kind, node, children }: { icon: IconName; title: string; kind: string; node: ElementNode; children?: React.ReactNode }) {
	const page = useStore(currentPage);
	const location = `${page?.name}${PAGE_SUFFIX}:${node.line}`;
	return (
		<div className="insp-head">
			<div className="insp-title">
				<Icon name={icon} className={kind.includes("omponent") || kind === "Instance" ? "comp" : ""} />
				<span className="insp-name">{title}</span>
				<span className="insp-kind">{kind}</span>
			</div>
			<button type="button" className="location" title="Show this line in the source panel" onClick={() => page && (setPrefs({ showSource: true }), goToLine(page.name, node.line))}>
				{location}
			</button>
			{children}
		</div>
	);
}

// ── Views per kind ──────────────────────────────────────────────

function FrameDesign({ path, node }: { path: Path; node: ElementNode }) {
	const system = useStore((s) => s.project.system);
	const w = attrNumber(node, "w", 1440);
	const h = attrNumber(node, "h", 900);
	const preset = FRAME_PRESETS.find((p) => p.w === w && p.h === h)?.id ?? "";
	const grid = parseGrid(attrString(node, "grid"));
	const modes = modesOf(system);
	const setGrid = (patch: Partial<{ columns: number; gutter: number; margin: number }>) => {
		const next = { ...(grid ?? { columns: 12, gutter: 24, margin: 80 }), ...patch };
		setOrRemove(path, "grid", `columns:${next.columns} gutter:${next.gutter} margin:${next.margin}`);
	};
	return (
		<>
			<PanelSection title="Frame" id="frame">
				<Select
					label="Frame size"
					value={preset}
					options={[{ value: "", label: "Custom size" }, ...FRAME_PRESETS.map((p) => ({ value: p.id, label: `${p.label} · ${p.w} × ${p.h}` }))]}
					onChange={(id) => {
						const p = FRAME_PRESETS.find((f) => f.id === id);
						if (p) edit((text) => setAttrs(text, path, { w: p.w, h: p.h }));
					}}
				/>
				<Row className="two">
					<NumberInput label="X" value={attrNumber(node, "x")} onCommit={(n) => setOrRemove(path, "x", n)} />
					<NumberInput label="Y" value={attrNumber(node, "y")} onCommit={(n) => setOrRemove(path, "y", n)} />
				</Row>
				<Row className="two">
					<NumberInput label="W" value={w} min={1} onCommit={(n) => setOrRemove(path, "w", n)} />
					<NumberInput label="H" value={h} min={1} onCommit={(n) => setOrRemove(path, "h", n)} />
				</Row>
				<Row className="two">
					<Labeled label="ID">
						<TextInput mono label="Frame id" value={attrString(node, "id") ?? ""} onCommit={(v) => setOrRemove(path, "id", v)} />
					</Labeled>
					{modes.length > 1 && (
						<Labeled label="Mode">
							<Select label="Variable mode" value={attrString(node, "theme") ?? ""} options={[{ value: "", label: modes[0] }, ...modes.slice(1).map((m) => ({ value: m, label: m }))]} onChange={(v) => setOrRemove(path, "theme", v || null)} />
						</Labeled>
					)}
				</Row>
			</PanelSection>
			<PanelSection
				title="Layout grid"
				id="grid"
				empty={!grid}
				actions={grid ? <IconButton icon="Minus" title="Remove layout grid" onClick={() => setOrRemove(path, "grid", null)} /> : <IconButton icon="Plus" title="Add layout grid" onClick={() => setGrid({ margin: w < 600 ? 16 : 80, gutter: w < 600 ? 16 : 24, columns: w < 600 ? 4 : 12 })} />}
			>
				{grid && (
					<Row className="three">
						<NumberInput label="Col" title="Columns" value={grid.columns} min={1} onCommit={(n) => setGrid({ columns: n })} />
						<NumberInput label="Gut" title="Gutter" value={grid.gutter} min={0} onCommit={(n) => setGrid({ gutter: n })} />
						<NumberInput label="Mar" title="Margin" value={grid.margin} min={0} onCommit={(n) => setGrid({ margin: n })} />
					</Row>
				)}
			</PanelSection>
		</>
	);
}

function ComponentDesign({ path, node }: { path: Path; node: ElementNode }) {
	const name = attrString(node, "name") ?? "";
	const def = useStore((s) => s.project.components.get(name));
	const children = elements(node.children);
	const [propName, setPropName] = useState("");
	const addVariant = () => {
		const prop = def?.props.find((p) => p.values);
		if (!prop) return toast("Add a prop with values first, like size = sm md lg", "error");
		const used = new Set(children.filter((c) => c.tag === "Variant").map((c) => attrString(c, prop.name)));
		const value = prop.values!.find((v) => !used.has(v) && v !== prop.default) ?? prop.values![0];
		const index = children.filter((c) => c.tag === "Prop" || c.tag === "Variant").length;
		edit((text) => insertNode(text, path, index, `<Variant ${prop.name}="${value}" class="" />`));
	};
	return (
		<>
			<PanelSection title="Component" id="component">
				<Labeled label="Name">
					<TextInput label="Component name" value={name} onCommit={(v) => /^[A-Z][A-Za-z0-9]*$/.test(v) ? setOrRemove(path, "name", v) : toast("Use PascalCase", "error")} />
				</Labeled>
				<p className="hint">Renaming does not rename its instances.</p>
			</PanelSection>
			<PanelSection title="Properties" id="props">
				{children.map((c, i) =>
					c.tag === "Prop" ? (
						<div key={i} className="prop-row">
							<button type="button" className="prop-name" onClick={() => select(childPath(path, i))}>
								<Icon name={attrString(c, "values") ? "List" : "Type"} size={12} />
								{attrString(c, "name")}
							</button>
							<span className="muted ellipsis">{attrString(c, "values") ?? "text"}</span>
							<IconButton icon="X" title="Remove the prop" onClick={() => edit((text) => removeNode(text, childPath(path, i)))} />
						</div>
					) : null,
				)}
				<form
					className="row"
					onSubmit={(e) => {
						e.preventDefault();
						const [prop, ...values] = propName.trim().split(/\s*[=:]\s*|\s+/).filter(Boolean);
						if (!prop || !/^[a-z][\w-]*$/.test(prop)) return toast("Write the prop name, then its values: size = sm md lg", "error");
						const index = children.filter((c) => c.tag === "Prop").length;
						const markup = values.length ? `<Prop name="${prop}" values="${values.join(" ")}" default="${values[0]}" />` : `<Prop name="${prop}" default="${prop}" />`;
						edit((text) => insertNode(text, path, index, markup));
						setPropName("");
					}}
				>
					<input className="input" placeholder="size = sm md lg…" aria-label="New prop: name, then values" value={propName} onChange={(e) => setPropName(e.target.value)} />
					<button type="submit" className="btn">
						Add
					</button>
				</form>
			</PanelSection>
			<PanelSection title="Variants" id="variants" actions={<IconButton icon="Plus" title="Add variant" onClick={addVariant} />}>
				{children.map((c, i) => {
					if (c.tag !== "Variant") return null;
					const when = c.attrs.filter((a) => a.name !== "class");
					return (
						<div key={i} className="variant-row">
							<button type="button" className="variant-when" onClick={() => select(childPath(path, i))}>
								{when.map((a) => `${a.name}=${a.value}`).join(" · ")}
							</button>
							<TextInput mono label="Variant classes" value={attrString(c, "class") ?? ""} onCommit={(v) => setOrRemove(childPath(path, i), "class", v)} placeholder="classes…" />
						</div>
					);
				})}
				{!children.some((c) => c.tag === "Variant") && <p className="hint">No variants. A variant adds classes when its props match.</p>}
			</PanelSection>
			<PanelSection title="Base layer" id="base">
				{children.map((c, i) =>
					c.tag === "Prop" || c.tag === "Variant" ? null : (
						<button key={i} type="button" className="btn wide" onClick={() => select(childPath(path, i))}>
							Style the base &lt;{c.tag}&gt;
						</button>
					),
				)}
			</PanelSection>
		</>
	);
}

function PropDesign({ path, node }: { path: Path; node: ElementNode }) {
	return (
		<PanelSection title="Prop" id="prop">
			<Labeled label="Name">
				<TextInput label="Prop name" value={attrString(node, "name") ?? ""} onCommit={(v) => setOrRemove(path, "name", v)} />
			</Labeled>
			<Labeled label="Values">
				<TextInput label="Values, separated by spaces" placeholder="text prop…" value={attrString(node, "values") ?? ""} onCommit={(v) => setOrRemove(path, "values", v || null)} />
			</Labeled>
			<Labeled label="Default">
				<TextInput label="Default value" value={attrString(node, "default") ?? ""} onCommit={(v) => setOrRemove(path, "default", v || null)} />
			</Labeled>
		</PanelSection>
	);
}

function VariantDesign({ path, node }: { path: Path; node: ElementNode }) {
	const when = node.attrs.filter((a) => a.name !== "class");
	return (
		<>
			<PanelSection title="When" id="when">
				{when.map((a) => (
					<Labeled key={a.name} label={a.name}>
						<TextInput label={a.name} value={String(a.value)} onCommit={(v) => setOrRemove(path, a.name, v)} />
					</Labeled>
				))}
			</PanelSection>
			<ClassList path={path} classes={classesOf(node)} shown={classesOf(node)} title="Classes when it matches" id="variant-classes" />
		</>
	);
}

function InstanceDesign({ path, node }: { path: Path; node: ElementNode }) {
	const project = useStore((s) => s.project);
	const def = project.components.get(node.tag);
	const swap = (to: string) =>
		edit((text) => {
			const keep = node.attrs.filter((a) => ["class", "goto", "name", "hidden", "locked"].includes(a.name));
			const attrs = keep.map((a) => (a.value === true ? ` ${a.name}` : ` ${a.name}="${a.value}"`)).join("");
			const inner = textOf(node);
			return { source: replaceNode(text, path, inner !== undefined ? `<${to}${attrs}>${inner}</${to}>` : `<${to}${attrs} />`), path };
		});
	return (
		<>
			<PanelSection title="Instance" id="instance">
				<Row>
					<Select label="Swap component" value={node.tag} options={[...project.components.keys()].sort().map((n) => ({ value: n, label: n }))} onChange={swap} />
					<IconButton icon="Component" title="Go to main component" onClick={goToMainComponent} disabled={!def} />
				</Row>
				{!def && <div className="error-box">Component &lt;{node.tag}&gt; does not exist.</div>}
				{def?.props.map((p) =>
					p.values ? (
						<Labeled key={p.name} label={p.name}>
							<Select
								label={p.name}
								value={attrString(node, p.name) ?? p.default}
								options={p.values.map((v) => ({ value: v, label: v === p.default ? `${v} (default)` : v }))}
								onChange={(v) => setOrRemove(path, p.name, v === p.default ? null : v)}
							/>
						</Labeled>
					) : (
						<Labeled key={p.name} label={p.name}>
							<TextInput label={p.name} value={attrString(node, p.name) ?? ""} placeholder={p.default} onCommit={(v) => setOrRemove(path, p.name, v || null)} />
						</Labeled>
					),
				)}
				{hasText(node) && textOf(node) !== undefined && (
					<Labeled label="Text">
						<TextInput label="Text" value={textOf(node) ?? ""} onCommit={(v) => edit((source) => setText(source, path, v))} />
					</Labeled>
				)}
			</PanelSection>
			<DesignSections paths={[path]} node={node} />
		</>
	);
}

function IconDesign({ path, node }: { path: Path; node: ElementNode }) {
	const palette = usePalette();
	const [query, setQuery] = useState("");
	const classes = classesOf(node);
	const size = /^size-(\d+(\.\d+)?)$/.exec(classes.find((c) => /^size-/.test(c)) ?? "")?.[1];
	const names = useMemo(() => {
		const q = query.toLowerCase().replace(/[\s-]/g, "");
		return [...ICONS.keys()].filter((n) => n.toLowerCase().includes(q)).slice(0, 48);
	}, [query]);
	return (
		<>
			<PanelSection title="Icon" id="icon">
				<Row className="two">
					<Labeled label="Name">
						<TextInput mono label="Icon name" value={attrString(node, "name") ?? ""} onCommit={(v) => setOrRemove(path, "name", v)} />
					</Labeled>
					<NumberInput label="Size" value={size ? Number(size) * 4 : 16} min={4} onCommit={(n) => edit((text) => setClasses(text, path, [...classes.filter((c) => !/^size-/.test(c)), spacingClass("size", n)]))} />
				</Row>
				<input className="input" placeholder="Search lucide icons…" aria-label="Search icons" value={query} onChange={(e) => setQuery(e.target.value)} />
				<div className="icon-grid">
					{names.map((n) => (
						<button key={n} type="button" title={n} onClick={() => setOrRemove(path, "name", n.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase())}>
							<Icon name={n} size={16} />
						</button>
					))}
				</div>
			</PanelSection>
			<PanelSection title="Color" id="iconColor">
				<ColorField classes={classes} prefix="text" id="textColor" paths={[path]} palette={palette} />
			</PanelSection>
		</>
	);
}

const ELEMENT_TAGS = ["div", "section", "header", "footer", "main", "nav", "aside", "p", "span", "h1", "h2", "h3", "label", "button", "a", "ul", "li", "input", "textarea", "img", "table", "tr", "td", "th"];

function ElementDesign({ path, node }: { path: Path; node: ElementNode }) {
	const text = textOf(node);
	const retag = (tag: string) =>
		edit((source) => {
			const page = currentPage();
			if (!page) return source;
			const markup = nodeSource(source, path).replace(new RegExp(`^<${node.tag}\\b`), `<${tag}`).replace(new RegExp(`</${node.tag}>$`), `</${tag}>`);
			return { source: replaceNode(source, path, markup), path };
		});
	return (
		<>
			<PanelSection title="Layer" id="layer">
				<Row className="two">
					<Labeled label="Tag">
						<Select label="HTML tag" value={node.tag} options={(ELEMENT_TAGS.includes(node.tag) ? ELEMENT_TAGS : [node.tag, ...ELEMENT_TAGS]).map((t) => ({ value: t, label: t }))} onChange={retag} />
					</Labeled>
					<Labeled label="Name">
						<TextInput label="Layer name" placeholder={node.tag} value={attrString(node, "name") ?? ""} onCommit={(v) => setOrRemove(path, "name", v || null)} />
					</Labeled>
				</Row>
				{text !== undefined && elements(node.children).length === 0 && (
					<Labeled label="Text">
						<TextInput label="Text" value={text} onCommit={(v) => edit((source) => setText(source, path, v))} />
					</Labeled>
				)}
				{node.tag === "img" && (
					<Labeled label="Source">
						<TextInput mono label="Image source" value={attrString(node, "src") ?? ""} onCommit={(v) => setOrRemove(path, "src", v)} />
					</Labeled>
				)}
			</PanelSection>
			<DesignSections paths={[path]} node={node} />
		</>
	);
}

function SectionDesign({ path, node }: { path: Path; node: ElementNode }) {
	return (
		<PanelSection title="Section" id="section">
			<Labeled label="Name">
				<TextInput label="Section name" value={attrString(node, "name") ?? ""} onCommit={(v) => setOrRemove(path, "name", v)} />
			</Labeled>
			<Row className="two">
				<NumberInput label="X" value={attrNumber(node, "x")} onCommit={(n) => setOrRemove(path, "x", n)} />
				<NumberInput label="Y" value={attrNumber(node, "y")} onCommit={(n) => setOrRemove(path, "y", n)} />
			</Row>
			<Row className="two">
				<button type="button" className="btn" onClick={() => addFrame(FRAME_PRESETS[0])}>
					<Icon name="Monitor" /> Add desktop
				</button>
				<button type="button" className="btn" onClick={() => addFrame(FRAME_PRESETS[3])}>
					<Icon name="Smartphone" /> Add mobile
				</button>
			</Row>
		</PanelSection>
	);
}

// ── System page ─────────────────────────────────────────────────

function ValueInput({ type, value, onCommit, label }: { type: VariableType; value: string; onCommit: (v: string) => void; label: string }) {
	const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : null;
	return (
		<div className="value-input">
			{type === "color" && (
				<label className="color-well" title="Pick a color" style={{ background: value || undefined }}>
					<input type="color" aria-label={`${label} color`} value={hex ?? "#888888"} onChange={(e) => onCommit(e.target.value)} />
				</label>
			)}
			<TextInput mono label={label} value={value} onCommit={onCommit} />
		</div>
	);
}

function CollectionDesign({ path, node }: { path: Path; node: ElementNode }) {
	const page = useStore(currentPage);
	const collection = useMemo(() => readSystem(page?.doc ?? null).collections.find((c) => c.path === path), [page, path]);
	if (!collection) return null;
	return (
		<>
			<PanelSection title="Collection" id="collection">
				<Labeled label="Name">
					<TextInput label="Collection name" value={collection.name} onCommit={(v) => setOrRemove(path, "name", v)} />
				</Labeled>
				<div className="chips">
					{collection.modes.map((m, i) => (
						<span key={m} className="chip">
							{m}
							{i === 0 && <span className="muted"> · default</span>}
							{collection.modes.length > 1 && (
								<button type="button" title={`Remove mode ${m}`} aria-label={`Remove mode ${m}`} onClick={() => removeMode(path, m)}>
									<Icon name="X" size={10} />
								</button>
							)}
						</span>
					))}
					<button type="button" className="btn small" onClick={() => addMode(path)}>
						<Icon name="Plus" size={12} /> Mode
					</button>
				</div>
			</PanelSection>
			<PanelSection title={`Variables · ${collection.variables.length}`} id="variables">
				{collection.variables.map((v) => (
					<div key={v.path} className="variable-row">
						<button type="button" className="variable-name" onClick={() => select(v.path)}>
							{v.type === "color" ? <Swatch color={v.values[collection.modes[0]]} /> : <Icon name={v.type === "length" ? "Ruler" : v.type === "font" ? "Type" : "Hash"} size={12} />}
							{v.name}
						</button>
						{collection.modes.map((m) => (
							<ValueInput key={m} type={v.type} label={`${v.name} ${m}`} value={v.values[m]} onCommit={(value) => setVariable(v.path, { [m]: value })} />
						))}
					</div>
				))}
				<Row>
					<Select label="New variable type" value="" options={[{ value: "", label: "Add variable…" }, ...VARIABLE_TYPES.map((t) => ({ value: t, label: t }))]} onChange={(t) => {
							const type = variableType(t);
							if (type) addVariable(path, type);
						}} />
				</Row>
			</PanelSection>
			<Attributes path={path} node={node} skip={new Set(["modes"])} />
		</>
	);
}

function VariableDesign({ path, node }: { path: Path; node: ElementNode }) {
	const page = useStore(currentPage);
	const system = useMemo(() => readSystem(page?.doc ?? null), [page]);
	const collection = system.collections.find((c) => path.startsWith(`${c.path}.`));
	const variable = collection?.variables.find((v) => v.path === path);
	if (!collection || !variable) return null;
	return (
		<PanelSection title="Variable" id="variable">
			<Row className="two">
				<Labeled label="Name">
					<TextInput mono label="Variable name" value={variable.name} onCommit={(v) => (/^[a-z][a-z0-9-]*$/.test(v) ? setOrRemove(path, "name", v) : toast("Use lowercase letters, digits and -", "error"))} />
				</Labeled>
				<Labeled label="Type">
					<Select label="Variable type" value={variable.type} options={VARIABLE_TYPES.map((t) => ({ value: t, label: t }))} onChange={(t) => setOrRemove(path, "type", t)} />
				</Labeled>
			</Row>
			{collection.modes.map((m) => (
				<Labeled key={m} label={m === "value" ? "Value" : m}>
					<ValueInput type={variable.type} label={m} value={variable.values[m]} onCommit={(value) => setVariable(path, { [m]: value })} />
				</Labeled>
			))}
			<p className="hint">
				Use it as <code>{variable.type === "color" ? `bg-${variable.name}` : `var(--${variable.name})`}</code>. Changes show in every frame.
			</p>
			<Attributes path={path} node={node} skip={new Set(["type", "value", ...collection.modes])} />
		</PanelSection>
	);
}

function TextStyleDesign({ path, node }: { path: Path; node: ElementNode }) {
	const palette = usePalette();
	const classes = classesOf(node);
	return (
		<>
			<PanelSection title="Text style" id="textstyle">
				<Labeled label="Name">
					<TextInput mono label="Text style name" value={attrString(node, "name") ?? ""} onCommit={(v) => setOrRemove(path, "name", v)} />
				</Labeled>
				<p className="hint">
					Use it as <code>type-{attrString(node, "name")}</code>.
				</p>
			</PanelSection>
			<TypographySection classes={classes} paths={[path]} palette={palette} styles={[]} />
			<OtherClasses path={path} classes={classes} />
		</>
	);
}

// ── Nothing or many selected ───────────────────────────────────

function PageDesign() {
	const page = useStore(currentPage);
	const prefs = useStore((s) => s.prefs);
	const system = useStore((s) => s.project.system);
	const palette = usePalette();
	if (!page) return null;
	if (page.name === SYSTEM_PAGE) {
		return (
			<>
				<PanelSection title="System" id="system">
					<p className="hint">Variables and text styles of the design. They compile to CSS after the project CSS, so a frame uses them as Tailwind classes.</p>
					<button type="button" className="btn wide" onClick={addCollection}>
						<Icon name="Plus" /> Collection
					</button>
					<button type="button" className="btn wide" onClick={addTextStyle}>
						<Icon name="Plus" /> Text style
					</button>
					<button type="button" className="btn wide" onClick={importSystem}>
						<Icon name="Download" /> Import from the project CSS
					</button>
				</PanelSection>
				<PanelSection title="Collections" id="collections">
					{system.collections.map((c) => (
						<button key={c.path} type="button" className="list-btn" onClick={() => select(c.path)}>
							<Icon name="Layers" size={12} />
							{c.name}
							<span className="muted">{plural(c.variables.length, "variable")}</span>
						</button>
					))}
				</PanelSection>
			</>
		);
	}
	const check = (key: keyof typeof prefs, label: string) => (
		<label className="check">
			<input type="checkbox" checked={Boolean(prefs[key])} onChange={(e) => setPrefs({ [key]: e.target.checked })} />
			{label}
		</label>
	);
	return (
		<>
			<PanelSection title="Page" id="page">
				<div className="kv">
					<span>File</span>
					<span className="mono">
						{page.name}
						{PAGE_SUFFIX}
					</span>
					<span>Sections</span>
					<span>{page.sections.length}</span>
					<span>Frames</span>
					<span>{page.frames.length}</span>
				</div>
			</PanelSection>
			<PanelSection title="Add frame" id="addframe">
				<div className="preset-list">
					{FRAME_PRESETS.map((p) => (
						<button key={p.id} type="button" className="list-btn" onClick={() => addFrame(p)}>
							<Icon name={p.w < 600 ? "Smartphone" : p.w < 1000 ? "Tablet" : "Monitor"} size={12} />
							{p.label}
							<span className="muted">
								{p.w} × {p.h}
							</span>
						</button>
					))}
				</div>
			</PanelSection>
			<PanelSection title="Canvas" id="canvas">
				{check("rulers", "Rulers")}
				{check("snap", "Snap to objects")}
				{check("layoutGrids", "Layout grids")}
				{check("pixelGrid", "Pixel grid at 800%")}
				{check("dotGrid", "Dot grid (always; it shows while you drag)")}
			</PanelSection>
			<PanelSection title="Colors" id="colors" actions={<IconButton icon="Settings2" title="Open the system page" onClick={openSystem} />}>
				<div className="swatch-grid">
					{palette.map((t) => (
						<span key={t.name} title={`${t.name}: ${t.value}`}>
							<Swatch color={t.value} size={18} />
						</span>
					))}
				</div>
			</PanelSection>
		</>
	);
}

function MultiDesign() {
	const selected = useStore((s) => s.selected);
	const page = useStore(currentPage);
	const paths = topSelection();
	const nodes = paths.map((p) => (page?.doc ? nodeAt(page.doc, p) : undefined)).filter((n): n is ElementNode => !!n);
	const positioned = nodes.every((n) => isPositioned(n));
	const align = (edge: AlignEdge, icon: IconName, title: string) => <IconButton icon={icon} title={title} onClick={() => alignSelection(edge)} />;
	return (
		<>
			<div className="insp-head">
				<div className="insp-title">
					<Icon name="Layers" />
					<span className="insp-name">{plural(selected.length, "layer")}</span>
				</div>
			</div>
			{positioned ? (
				<PanelSection title="Align" id="align">
					<Row>
						{align("left", "AlignStartVertical", "Align left (⌥A)")}
						{align("hcenter", "AlignCenterVertical", "Align horizontal centers (⌥H)")}
						{align("right", "AlignEndVertical", "Align right (⌥D)")}
						{align("top", "AlignStartHorizontal", "Align top (⌥W)")}
						{align("vcenter", "AlignCenterHorizontal", "Align vertical centers (⌥V)")}
						{align("bottom", "AlignEndHorizontal", "Align bottom (⌥S)")}
					</Row>
					<Row>
						<IconButton icon="AlignHorizontalDistributeCenter" title="Distribute horizontal spacing" onClick={() => distributeSelection("x")} />
						<IconButton icon="AlignVerticalDistributeCenter" title="Distribute vertical spacing" onClick={() => distributeSelection("y")} />
					</Row>
				</PanelSection>
			) : (
				<>
					<PanelSection title="Selection" id="multi">
						<Row className="two">
							<button type="button" className="btn" onClick={() => groupSelection(false)}>
								Group
							</button>
							<button type="button" className="btn" onClick={() => groupSelection(true)}>
								Wrap in flex
							</button>
						</Row>
					</PanelSection>
					{nodes[0] && <DesignSections paths={paths} node={nodes[0]} />}
				</>
			)}
		</>
	);
}

// ── Prototype and Code tabs ─────────────────────────────────────

function Prototype({ path, node }: { path: Path; node: ElementNode }) {
	const pages = useStore((s) => s.pages);
	const pageName = useStore((s) => s.page);
	const project = useStore((s) => s.project);
	if (node.tag === "Frame") {
		const key = `${pageName}#${attrString(node, "id")}`;
		const incoming: { page: string; path: Path; line: number; label: string }[] = [];
		for (const p of pages) {
			if (!p.doc) continue;
			const visit = (nodes: ElementNode[], base: Path | null) =>
				nodes.forEach((n, i) => {
					const childP = childPath(base, i);
					const goto = attrString(n, "goto");
					if (goto && resolveGoto(p.name, goto) === key) incoming.push({ page: p.name, path: childP, line: n.line, label: attrString(n, "name") ?? textOf(n) ?? n.tag });
					visit(elements(n.children), childP);
				});
			visit(elements(p.doc.children), null);
		}
		return (
			<>
				<PanelSection title="Flow" id="flow">
					<button type="button" className="btn primary wide" onClick={startPlay}>
						<Icon name="Play" /> Play from this frame
					</button>
				</PanelSection>
				<PanelSection title={`Links to this frame · ${incoming.length}`} id="incoming">
					{incoming.length === 0 && <p className="hint">No layer links here. Select a layer and set “On click”.</p>}
					{incoming.map((l) => (
						<button key={`${l.page}${l.path}`} type="button" className="list-btn" onClick={() => select(l.path, l.page)}>
							<Icon name="Link" size={12} />
							<span className="ellipsis">{l.label}</span>
							<span className="muted">
								{l.page}:{l.line}
							</span>
						</button>
					))}
				</PanelSection>
			</>
		);
	}
	const value = attrString(node, "goto") ?? "";
	const target = value ? findFrame(project, resolveGoto(pageName, value)) : undefined;
	const choices = [{ value: "", label: "None" }];
	for (const p of pages) for (const f of p.frames) choices.push({ value: p.name === pageName ? `#${f.id}` : `${p.name}#${f.id}`, label: `${p.name === pageName ? "" : `${p.name} › `}${f.name}` });
	if (value && !target) choices.push({ value, label: `${value} (missing)` });
	return (
		<PanelSection title="Interaction" id="interaction">
			<Labeled label="On click">
				<Select label="Navigate to" value={value} options={choices} onChange={(v) => setOrRemove(path, "goto", v || null)} />
			</Labeled>
			{value && !target && <div className="error-box">No frame {value}.</div>}
			{target && (
				<button type="button" className="list-btn" onClick={() => select(target.path, target.page)}>
					<Icon name="ArrowRight" size={12} /> Go to {target.name}
				</button>
			)}
		</PanelSection>
	);
}

function Code({ path }: { path: Path | null }) {
	const page = useStore(currentPage);
	const source = page && path ? nodeSource(page.text, path) : (page?.text ?? "");
	const [draft, setDraft] = useState<string | null>(null);
	const text = draft ?? source;
	return (
		<div className="code-tab">
			<textarea className="code-area mono" spellCheck={false} value={text} onChange={(e) => setDraft(e.target.value)} aria-label="Markup of the selection" />
			<Row>
				<button
					type="button"
					className="btn primary"
					disabled={draft === null || draft === source}
					onClick={() => {
						if (draft === null) return;
						const ok = path ? edit((t) => ({ source: replaceNode(t, path, draft), path })) : edit(() => draft);
						if (ok) setDraft(null);
					}}
				>
					Apply
				</button>
				<button type="button" className="btn" disabled={draft === null} onClick={() => setDraft(null)}>
					Reset
				</button>
				<span className="spacer" />
				<IconButton icon="Copy" title="Copy" onClick={() => navigator.clipboard.writeText(text).then(() => toast("Copied the markup"))} />
			</Row>
			<p className="hint">{path ? "The markup of the selected layer." : `The whole ${page?.name}${PAGE_SUFFIX}.`} Apply writes it to the file.</p>
		</div>
	);
}

// ── Panel ───────────────────────────────────────────────────────

export function Inspector() {
	const node = useStore(selectedNode);
	const path = useStore((s) => s.selection);
	const count = useStore((s) => s.selected.length);
	const tab = useStore((s) => s.prefs.rightTab);
	const pageName = useStore((s) => s.page);
	const project = useStore((s) => s.project);

	let design: React.ReactNode;
	if (count > 1) design = <MultiDesign />;
	else if (!node || !path) design = <PageDesign />;
	else {
		const title = attrString(node, "name") ?? node.tag;
		const kinds: Record<string, [IconName, string, React.ReactNode]> = {
			Section: ["SquareDashed", "Section", <SectionDesign path={path} node={node} />],
			Frame: ["Frame", "Frame", <><FrameDesign path={path} node={node} /><DesignSections paths={[path]} node={node} frame /></>],
			Component: ["Component", "Component", <ComponentDesign path={path} node={node} />],
			Prop: ["SlidersHorizontal", "Prop", <PropDesign path={path} node={node} />],
			Variant: ["Shapes", "Variant", <VariantDesign path={path} node={node} />],
			Icon: ["Smile", "Icon", <IconDesign path={path} node={node} />],
			Collection: ["Layers", "Collection", <CollectionDesign path={path} node={node} />],
			Variable: ["Variable", "Variable", <VariableDesign path={path} node={node} />],
			TextStyle: ["Type", "Text style", <TextStyleDesign path={path} node={node} />],
		};
		const instance = isComponentTag(node.tag) && !kinds[node.tag];
		const [icon, kind, body] = kinds[node.tag] ?? (instance ? ["Diamond", "Instance", <InstanceDesign path={path} node={node} />] : ["Square", `<${node.tag}>`, <ElementDesign path={path} node={node} />]);
		const showClasses = !["Section", "Component", "Prop", "Variant", "Collection", "Variable", "TextStyle"].includes(node.tag);
		design = (
			<>
				<Header icon={icon} title={node.tag === "Icon" ? (attrString(node, "name") ?? "icon") : title} kind={kind} node={node}>
					{!isPositioned(node) && !["Prop", "Variant", "Collection", "Variable", "TextStyle", "Icon"].includes(node.tag) && !instance && pageName !== SYSTEM_PAGE && (
						<button type="button" className="btn small" onClick={createComponentFromSelection} title="Create component (⌥⌘K)">
							<Icon name="Component" size={12} /> Make component
						</button>
					)}
				</Header>
				{body}
				{showClasses && <OtherClasses path={path} classes={classesOf(node)} />}
				{showClasses && <Attributes path={path} node={node} skip={new Set(instance ? (project.components.get(node.tag)?.props.map((p) => p.name) ?? []) : [])} />}
			</>
		);
	}

	return (
		<div className="inspector">
			<div className="panel-tabs">
				{(["design", "prototype", "code"] as const).map((t) => (
					<button key={t} type="button" className={`panel-tab${tab === t ? " active" : ""}`} onClick={() => setPrefs({ rightTab: t })}>
						{t[0].toUpperCase() + t.slice(1)}
					</button>
				))}
				<span className="spacer" />
				<IconButton icon="PanelRightClose" title="Hide the right panel (⌥⌘2)" onClick={() => setPrefs({ showRight: false })} />
			</div>
			<div className="panel-scroll">
				{tab === "design" && design}
				{tab === "prototype" && (node && path && count === 1 ? <Prototype path={path} node={node} /> : <p className="hint pad">Select a frame or a layer to set what a click does.</p>)}
				{tab === "code" && <Code path={count === 1 ? path : null} />}
			</div>
		</div>
	);
}


import { useAtomValue } from "jotai";
import { type KeyboardEvent, useMemo, useState } from "react";
import { FONT_SIZES, FONT_WEIGHTS, LEADINGS, RADII, SHADOWS, type SizeMode, TRACKINGS, otherClasses, readProperty, sizeClass, readSize, spacingPx } from "../../core/classes";
import { nodeClasses, setAttribute, setClasses } from "../../core/edit";
import { isComponentTag, hasAttribute } from "../../core/parse";
import { LAYER_ATTRIBUTES } from "../../core/render";
import { edit } from "../page-edits";
import { projectAtom } from "../project.atoms";
import { Icon, IconButton, NumberInput, PanelSection, Row, SegmentedControl, TextInput, capitalized } from "../ui";
import type { SegmentedControlProps, SelectOption } from "../ui.types";
import { editClasses, setOrRemoveAttribute, setProperty } from "./class-edits";
import type { AlignGridProps, AttributesSectionProps, ClassListSectionProps, DesignSectionsProps, OtherClassesSectionProps, SectionProps, SizeFieldProps, TypographySectionProps } from "./design-sections.types";
import { ChoiceField, ColorField, SpacingField } from "./fields";
import {
	ALIGNMENTS,
	type Alignment,
	type LayoutKind,
	fillClass,
	readAlignment,
	readClassNumber,
	readLayoutKind,
	showsTypography,
	withAlignment,
	withBorderSides,
	withLayoutKind,
	withPadding,
} from "./section-classes";

const SIZE_MODES: { mode: SizeMode["mode"]; label: string }[] = [
	{ mode: "fixed", label: "Fixed" },
	{ mode: "hug", label: "Hug" },
	{ mode: "fill", label: "Fill" },
	{ mode: "auto", label: "Auto" },
];

const LAYOUT_KIND_OPTIONS: SegmentedControlProps<LayoutKind>["options"] = [
	{ value: "block", icon: "Square", title: "block (no flex or grid)" },
	{ value: "row", icon: "ArrowRight", title: "flex (flex-row)" },
	{ value: "col", icon: "ArrowDown", title: "flex flex-col" },
	{ value: "grid", icon: "LayoutGrid", title: "grid" },
];

const POSITION_OPTIONS: SelectOption[] = [
	{ value: "", label: "Static" },
	{ value: "relative", label: "Relative" },
	{ value: "absolute", label: "Absolute" },
	{ value: "fixed", label: "Fixed" },
	{ value: "sticky", label: "Sticky" },
];

const FONT_SIZE_PX: Record<(typeof FONT_SIZES)[number], number> = { xs: 12, sm: 14, base: 16, lg: 18, xl: 20, "2xl": 24, "3xl": 30, "4xl": 36, "5xl": 48, "6xl": 60 };
const LEADING_VALUES: Record<(typeof LEADINGS)[number], string> = { none: "1", tight: "1.25", snug: "1.375", normal: "1.5", relaxed: "1.625", loose: "2" };

const FONT_SIZE_OPTIONS: SelectOption[] = [{ value: "", label: "Inherit" }, ...FONT_SIZES.map((fontSize) => ({ value: `text-${fontSize}`, label: `${FONT_SIZE_PX[fontSize]} · ${fontSize}` }))];
const FONT_WEIGHT_OPTIONS: SelectOption[] = [{ value: "", label: "Inherit" }, ...FONT_WEIGHTS.map((fontWeight) => ({ value: `font-${fontWeight}`, label: capitalized(fontWeight) }))];
const LEADING_OPTIONS: SelectOption[] = [{ value: "", label: "Inherit" }, ...LEADINGS.map((leading) => ({ value: `leading-${leading}`, label: `${LEADING_VALUES[leading]} · ${leading}` }))];
const TRACKING_OPTIONS: SelectOption[] = [{ value: "", label: "Inherit" }, ...TRACKINGS.map((tracking) => ({ value: `tracking-${tracking}`, label: capitalized(tracking) }))];

const TEXT_ALIGN_OPTIONS: SegmentedControlProps<string>["options"] = [
	{ value: "text-left", icon: "AlignLeft", title: "text-left" },
	{ value: "text-center", icon: "AlignCenter", title: "text-center" },
	{ value: "text-right", icon: "AlignRight", title: "text-right" },
	{ value: "text-justify", icon: "AlignJustify", title: "text-justify" },
];

const BORDER_OPTIONS: SelectOption[] = [
	{ value: "", label: "None" },
	{ value: "border", label: "All sides" },
	{ value: "border-t", label: "Top" },
	{ value: "border-b", label: "Bottom" },
	{ value: "border-l", label: "Left" },
	{ value: "border-r", label: "Right" },
	{ value: "border-x", label: "Left and right" },
	{ value: "border-y", label: "Top and bottom" },
	{ value: "border-2", label: "All · 2px" },
	{ value: "border-4", label: "All · 4px" },
];

const ROUNDED_RADII = RADII.filter((radius) => radius !== "none");
const RADIUS_OPTIONS: SelectOption[] = [
	{ value: "", label: "Square" },
	{ value: "rounded", label: "Rounded" },
	...ROUNDED_RADII.map((radius) => ({ value: `rounded-${radius}`, label: radius === "full" ? "Full" : radius })),
];

const SHADOW_OPTIONS: SelectOption[] = [{ value: "", label: "No shadow" }, { value: "shadow", label: "Shadow" }, ...SHADOWS.map((shadow) => ({ value: `shadow-${shadow}`, label: `Shadow ${shadow}` }))];

const OVERFLOW_OPTIONS: SelectOption[] = [
	{ value: "", label: "Visible" },
	{ value: "overflow-hidden", label: "Clip" },
	{ value: "overflow-auto", label: "Scroll when needed" },
	{ value: "overflow-scroll", label: "Always scroll" },
];

/** The attributes that a section or a view of the Inspector edits, so the Attributes section leaves them out. */
const ATTRIBUTES_WITH_OWN_CONTROL = new Set([...LAYER_ATTRIBUTES, "id", "x", "y", "w", "h", "theme", "grid"]);
const ATTRIBUTE_NAME_PATTERN = /^[a-zA-Z][\w-]*$/;

export function TypographySection({ layers, textStyleNames }: TypographySectionProps) {
	const { classes, paths } = layers;
	const textAlign = readProperty(classes, "textAlign") ?? null;
	const hasTextStyles = textStyleNames.length > 0;
	const textStyleOptions = [{ value: "", label: "No text style" }, ...textStyleNames.map((styleName) => ({ value: `type-${styleName}`, label: styleName }))];
	const toggleTextAlign = (className: string) => setProperty(paths, "textAlign", className === textAlign ? null : className);
	return (
		<PanelSection title="Typography" id="text">
			{hasTextStyles && <ChoiceField id="textStyle" icon="Type" title="Text style" layers={layers} options={textStyleOptions} />}
			<Row className="two">
				<ChoiceField id="fontSize" icon="ALargeSmall" title="Font size" layers={layers} options={FONT_SIZE_OPTIONS} />
				<ChoiceField id="fontWeight" icon="Bold" title="Font weight" layers={layers} options={FONT_WEIGHT_OPTIONS} />
			</Row>
			<Row className="two">
				<ChoiceField id="leading" icon="UnfoldVertical" title="Line height" layers={layers} options={LEADING_OPTIONS} />
				<ChoiceField id="tracking" icon="UnfoldHorizontal" title="Letter spacing" layers={layers} options={TRACKING_OPTIONS} />
			</Row>
			<Row>
				<SegmentedControl label="Text align" value={textAlign} onChange={toggleTextAlign} options={TEXT_ALIGN_OPTIONS} />
			</Row>
			<ColorField layers={layers} prefix="text" id="textColor" />
		</PanelSection>
	);
}

export function ClassListSection({ path, classes, chipClasses, title, id }: ClassListSectionProps) {
	const [draft, setDraft] = useState("");
	const commit = (nextClasses: string[]) => edit((text) => setClasses(text, path, nextClasses));
	const removeClass = (className: string) => {
		const keptClasses = classes.filter((other) => other !== className);
		commit(keptClasses);
	};
	const addOnEnter = (event: KeyboardEvent) => {
		if (event.key !== "Enter" || !draft.trim()) return;
		const typedClasses = draft.trim().split(/\s+/);
		const addedClasses = typedClasses.filter((className) => !classes.includes(className));
		commit([...classes, ...addedClasses]);
		setDraft("");
	};
	const count = chipClasses.length ? ` · ${chipClasses.length}` : "";
	return (
		<PanelSection title={`${title}${count}`} id={id}>
			<div className="chips">
				{chipClasses.map((chipClass, index) => (
					<span key={`${chipClass}${index}`} className="chip">
						{chipClass}
						<button type="button" title={`Remove ${chipClass}`} aria-label={`Remove ${chipClass}`} onClick={() => removeClass(chipClass)}>
							<Icon name="X" size={10} />
						</button>
					</span>
				))}
				<input className="chip-input" placeholder="Add class…" aria-label="Add a class" value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={addOnEnter} />
			</div>
		</PanelSection>
	);
}

/** The classes that no section owns, such as `hover:bg-muted` or `truncate`. */
export function OtherClassesSection({ path, classes }: OtherClassesSectionProps) {
	const chipClasses = otherClasses(classes);
	return <ClassListSection path={path} classes={classes} chipClasses={chipClasses} title="Other" id="other" />;
}

export function AttributesSection({ path, node, skip }: AttributesSectionProps) {
	const [newName, setNewName] = useState("");
	const attributes = node.attributes.filter((attribute) => !skip.has(attribute.name) && !ATTRIBUTES_WITH_OWN_CONTROL.has(attribute.name));
	const rows = attributes.map(({ name, value }) => ({ name, text: value === true ? "" : String(value) }));
	const addOnEnter = (event: KeyboardEvent) => {
		if (event.key !== "Enter" || !ATTRIBUTE_NAME_PATTERN.test(newName) || hasAttribute(node, newName)) return;
		edit((text) => setAttribute(text, path, newName, ""));
		setNewName("");
	};
	return (
		<PanelSection title="Attributes" id="attrs" defaultOpen={false}>
			{rows.map((row) => (
				<Row key={row.name} className="attribute-row">
					<span className="attribute-name mono">{row.name}</span>
					<TextInput label={row.name} value={row.text} onCommit={(value) => setOrRemoveAttribute(path, row.name, value === "" ? true : value)} />
					<IconButton icon="X" title={`Remove ${row.name}`} onClick={() => setOrRemoveAttribute(path, row.name, null)} />
				</Row>
			))}
			<input className="input mono" placeholder="Add attribute name…" aria-label="Add an attribute" value={newName} onChange={(event) => setNewName(event.target.value)} onKeyDown={addOnEnter} />
		</PanelSection>
	);
}

export function DesignSections({ paths, node, isFrame }: DesignSectionsProps) {
	const { textStyles } = useAtomValue(projectAtom).system;
	const textStyleNames = useMemo(() => textStyles.map((textStyle) => textStyle.name), [textStyles]);
	const classes = nodeClasses(node);
	const layers = { classes, paths };
	const showsSize = !isFrame;
	const showsLayout = isFrame || !isComponentTag(node.tag);
	const showsText = !isFrame && showsTypography(node);
	return (
		<>
			{showsSize && <SizeSection layers={layers} />}
			{showsLayout && <LayoutSection layers={layers} />}
			<PaddingSection layers={layers} />
			{showsText && <TypographySection layers={layers} textStyleNames={textStyleNames} />}
			<BackgroundSection layers={layers} />
			<BorderSection layers={layers} />
			<EffectsSection layers={layers} />
		</>
	);
}

function SizeSection({ layers }: SectionProps) {
	return (
		<PanelSection title="Size" id="size">
			<Row className="two">
				<SizeField axis="width" layers={layers} />
				<SizeField axis="height" layers={layers} />
			</Row>
		</PanelSection>
	);
}

function SizeField({ axis, layers }: SizeFieldProps) {
	const { classes, paths } = layers;
	const size = readSize(classes, axis);
	const letter = axis === "width" ? "W" : "H";
	const autoClass = axis === "width" ? "w-auto" : "h-auto";
	const title = size.className ?? autoClass;
	const fixedPx = size.mode === "fixed" ? size.px : null;
	const modeLabel = SIZE_MODES.find((sizeMode) => sizeMode.mode === size.mode)?.label;
	const setFixedSize = (px: number) => {
		const className = sizeClass(axis, "fixed", px);
		setProperty(paths, axis, className);
	};
	const selectMode = (value: string) => {
		const mode = SIZE_MODES.find((sizeMode) => sizeMode.mode === value)?.mode ?? "auto";
		const className = mode === "fill" ? fillClass(axis, paths) : sizeClass(axis, mode, size.px);
		setProperty(paths, axis, className);
	};
	return (
		<div className="size-field" title={title}>
			<NumberInput label={letter} value={fixedPx} placeholder={modeLabel} min={0} onCommit={setFixedSize} />
			<select className="input select compact" aria-label={`${letter} mode`} value={size.mode} onChange={(event) => selectMode(event.target.value)}>
				{SIZE_MODES.map((sizeMode) => (
					<option key={sizeMode.mode} value={sizeMode.mode}>
						{sizeMode.label}
					</option>
				))}
			</select>
		</div>
	);
}

/** The 3×3 grid sets `justify-*` on the main axis and `items-*` on the cross axis. */
function AlignGrid({ layers, isColumn }: AlignGridProps) {
	const { classes, paths } = layers;
	const justify = readProperty(classes, "justify");
	const hasSpaceBetween = justify === "justify-between";
	const mainAlignment = hasSpaceBetween ? null : (readAlignment(justify) ?? "start");
	const alignClass = readProperty(classes, "align");
	const crossAlignment = readAlignment(alignClass);
	const align = (mainAt: Alignment, crossAt: Alignment) => editClasses(paths, (layerClasses) => withAlignment(layerClasses, { mainAt, crossAt, hasSpaceBetween }));
	const positions = ALIGNMENTS.flatMap((rowAt) => ALIGNMENTS.map((columnAt) => ({ mainAt: isColumn ? rowAt : columnAt, crossAt: isColumn ? columnAt : rowAt })));
	const cells = positions.map(({ mainAt, crossAt }) => {
		const isMainCell = hasSpaceBetween || mainAlignment === mainAt;
		const isOn = isMainCell && crossAlignment === crossAt;
		const isImplied = isMainCell && crossAlignment === null;
		const justifyClass = mainAt === "start" ? "" : ` justify-${mainAt}`;
		const alignmentTitle = `items-${crossAt}${hasSpaceBetween ? " justify-between" : justifyClass}`;
		const className = isOn ? "on" : isImplied ? "hint" : "";
		return { mainAt, crossAt, alignmentTitle, className, isOn };
	});
	return (
		<div className="align-grid" role="group" aria-label="Alignment">
			{cells.map((cell) => (
				<button
					key={`${cell.mainAt}${cell.crossAt}`}
					type="button"
					className={cell.className}
					title={cell.alignmentTitle}
					aria-label={cell.alignmentTitle}
					aria-pressed={cell.isOn}
					onClick={() => align(cell.mainAt, cell.crossAt)}
				>
					<span />
				</button>
			))}
		</div>
	);
}

function LayoutSection({ layers }: SectionProps) {
	const { classes, paths } = layers;
	const layoutKind = readLayoutKind(classes);
	const isFlex = layoutKind === "row" || layoutKind === "col";
	const isColumn = layoutKind === "col";
	const isGrid = layoutKind === "grid";
	const wraps = readProperty(classes, "wrap") === "flex-wrap";
	const hasSpaceBetween = readProperty(classes, "justify") === "justify-between";
	const gridColumns = readClassNumber(classes, "gridCols", /^grid-cols-(\d+)$/, 0);
	const gridTitle = readProperty(classes, "gridCols") ?? "grid-cols-none";
	const wrapTitle = wraps ? "flex-wrap: on" : "flex-wrap: off";
	const gapIcon = isColumn ? "BetweenVerticalStart" : "BetweenHorizontalStart";
	const spaceIcon = isColumn ? "AlignVerticalSpaceBetween" : "AlignHorizontalSpaceBetween";
	const spaceTitle = hasSpaceBetween ? "justify-between: on" : "justify-between: off";
	const setLayoutKind = (nextKind: LayoutKind) => editClasses(paths, (layerClasses) => withLayoutKind(layerClasses, nextKind));
	const toggleWrap = () => setProperty(paths, "wrap", wraps ? null : "flex-wrap");
	const toggleSpaceBetween = () => setProperty(paths, "justify", hasSpaceBetween ? null : "justify-between");
	const setGridColumns = (columns: number) => setProperty(paths, "gridCols", `grid-cols-${columns}`);
	return (
		<PanelSection title="Layout" id="layout">
			<Row>
				<SegmentedControl label="Layout" value={layoutKind} onChange={setLayoutKind} options={LAYOUT_KIND_OPTIONS} />
				{isFlex && <IconButton icon="WrapText" title={wrapTitle} active={wraps} onClick={toggleWrap} />}
			</Row>
			{isFlex && (
				<Row className="align-row">
					<AlignGrid layers={layers} isColumn={isColumn} />
					<div className="align-side">
						<SpacingField id="gap" prefix="gap" icon={gapIcon} layers={layers} />
						<IconButton icon={spaceIcon} title={spaceTitle} active={hasSpaceBetween} onClick={toggleSpaceBetween} />
					</div>
				</Row>
			)}
			{isGrid && (
				<Row className="two">
					<NumberInput label={<Icon name="Columns3" size={12} />} title={gridTitle} value={gridColumns} min={1} onCommit={setGridColumns} />
					<SpacingField id="gap" prefix="gap" icon="Grid3x3" layers={layers} />
				</Row>
			)}
			<Row className="two">
				<ChoiceField id="position" icon="Move" title="Position" layers={layers} options={POSITION_OPTIONS} />
			</Row>
		</PanelSection>
	);
}

function PaddingSection({ layers }: SectionProps) {
	const { classes, paths } = layers;
	const padding = readProperty(classes, "padding");
	const paddingX = readProperty(classes, "paddingX");
	const paddingY = readProperty(classes, "paddingY");
	const allSidesPx = spacingPx(padding);
	const horizontalPx = spacingPx(paddingX) ?? allSidesPx ?? 0;
	const verticalPx = spacingPx(paddingY) ?? allSidesPx ?? 0;
	const horizontalTitle = `Left and right: ${paddingX ?? padding ?? "px-0"}`;
	const verticalTitle = `Top and bottom: ${paddingY ?? padding ?? "py-0"}`;
	const setPadding = (nextHorizontalPx: number, nextVerticalPx: number) => editClasses(paths, (layerClasses) => withPadding(layerClasses, nextHorizontalPx, nextVerticalPx));
	return (
		<PanelSection title="Padding" id="padding">
			<Row className="two">
				<NumberInput label={<Icon name="ChevronsLeftRight" size={12} />} title={horizontalTitle} value={horizontalPx} min={0} onCommit={(value) => setPadding(value, verticalPx)} />
				<NumberInput label={<Icon name="ChevronsUpDown" size={12} />} title={verticalTitle} value={verticalPx} min={0} onCommit={(value) => setPadding(horizontalPx, value)} />
			</Row>
		</PanelSection>
	);
}

function BackgroundSection({ layers }: SectionProps) {
	const { classes, paths } = layers;
	const background = readProperty(classes, "background");
	const removeBackground = () => setProperty(paths, "background", null);
	const addBackground = () => setProperty(paths, "background", "bg-muted");
	const backgroundButton = background ? <IconButton icon="Minus" title={`Remove ${background}`} onClick={removeBackground} /> : <IconButton icon="Plus" title="Add bg-muted" onClick={addBackground} />;
	return (
		<PanelSection title="Background" id="fill" isUnset={!background} actions={backgroundButton}>
			<ColorField layers={layers} prefix="bg" id="background" />
		</PanelSection>
	);
}

function BorderSection({ layers }: SectionProps) {
	const { classes, paths } = layers;
	const borderWidth = readProperty(classes, "borderWidth");
	const selectSides = (sides: string) => editClasses(paths, (layerClasses) => withBorderSides(layerClasses, sides));
	return (
		<PanelSection title="Border" id="border">
			<Row className="two">
				<ChoiceField id="borderWidth" icon="Square" title="Border" layers={layers} onSelect={selectSides} options={BORDER_OPTIONS} />
				<ChoiceField id="radius" icon="SquareRoundCorner" title="Corner radius" layers={layers} options={RADIUS_OPTIONS} />
			</Row>
			{borderWidth && <ColorField layers={layers} prefix="border" id="borderColor" />}
		</PanelSection>
	);
}

function EffectsSection({ layers }: SectionProps) {
	const { classes, paths } = layers;
	const opacity = readClassNumber(classes, "opacity", /^opacity-(\d+)$/, 100);
	const opacityTitle = readProperty(classes, "opacity") ?? "opacity-100";
	const setOpacity = (percent: number) => {
		const roundedPercent = Math.round(percent);
		setProperty(paths, "opacity", percent >= 100 ? null : `opacity-${roundedPercent}`);
	};
	return (
		<PanelSection title="Effects" id="effects">
			<Row className="two">
				<NumberInput label={<Icon name="Blend" size={12} />} title={opacityTitle} value={opacity} min={0} suffix="%" onCommit={setOpacity} />
				<ChoiceField id="shadow" icon="Layers" title="Shadow" layers={layers} options={SHADOW_OPTIONS} />
			</Row>
			<Row className="two">
				<ChoiceField id="overflow" icon="Crop" title="Overflow" layers={layers} options={OVERFLOW_OPTIONS} />
			</Row>
		</PanelSection>
	);
}

import { useAtomValue } from "jotai";
import { useMemo, useState } from "react";
import { spacingClass } from "../../core/classes";
import { nodeClasses, setAttributes, setClasses, setTag, swapComponent } from "../../core/edit";
import { DEFAULT_FRAME_SIZE, MOBILE_BREAKPOINT_WIDTH } from "../../core/frames";
import { type IconName, iconKebabName } from "../../core/icons";
import { numberAttribute, stringAttribute, elements, elementText } from "../../core/parse";
import { PAGE_SUFFIX } from "../../core/project";
import { LAYER_ATTRIBUTES } from "../../core/render";
import { selectableFrameModes } from "../../core/tokens";
import { goToMainComponent } from "../component-actions";
import { iconNamesMatching } from "../icon-search";
import { DESKTOP_PRESET, FRAME_PRESETS, MOBILE_PRESET, addFrame } from "../insert-actions";
import { readLayoutGrid } from "../layout";
import type { LayoutGrid } from "../layout.types";
import { edit } from "../page-edits";
import { setPreferences } from "../prefs.atoms";
import { currentPageAtom, projectAtom } from "../project.atoms";
import { Icon, IconButton, IconGrid, LabeledField, NumberInput, PanelSection, Row, Select, TextInput } from "../ui";
import type { SelectOption } from "../ui.types";
import { setLayerText, setOrRemoveAttribute } from "./class-edits";
import { DesignSections } from "./design-sections";
import { ColorField } from "./fields";
import type { InstancePropFieldProps, LayerDesignProps, LayerHeaderProps } from "./layer-designs.types";
import { showsTypography } from "./section-classes";

const FRAME_SIZE_OPTIONS: SelectOption[] = [{ value: "", label: "Custom size" }, ...FRAME_PRESETS.map((preset) => ({ value: preset.id, label: `${preset.label} · ${preset.w} × ${preset.h}` }))];
const ELEMENT_TAGS = ["div", "section", "header", "footer", "main", "nav", "aside", "p", "span", "h1", "h2", "h3", "label", "button", "a", "ul", "li", "input", "textarea", "img", "table", "tr", "td", "th"];

export function LayerHeader({ icon, iconClassName, title, kind, node, children }: LayerHeaderProps) {
	const page = useAtomValue(currentPageAtom);
	const location = `${page?.name}${PAGE_SUFFIX}:${node.line}`;
	return (
		<div className="insp-head">
			<div className="insp-title">
				<Icon name={icon} className={iconClassName} />
				<span className="insp-name">{title}</span>
				<span className="insp-kind">{kind}</span>
			</div>
			<button type="button" className="location" title="Show the code" onClick={() => setPreferences({ rightTab: "code" })}>
				{location}
			</button>
			{children}
		</div>
	);
}

export function FrameDesign({ path, node }: LayerDesignProps) {
	const { system } = useAtomValue(projectAtom);
	const width = numberAttribute(node, "w", DEFAULT_FRAME_SIZE.w);
	const height = numberAttribute(node, "h", DEFAULT_FRAME_SIZE.h);
	const presetId = FRAME_PRESETS.find((preset) => preset.w === width && preset.h === height)?.id ?? "";
	const gridAttribute = stringAttribute(node, "grid");
	const layoutGrid = readLayoutGrid(gridAttribute);
	const frameId = stringAttribute(node, "id") ?? "";
	const modes = selectableFrameModes(system);
	const hasModes = modes.length > 1;
	const modeOptions = modes.map((mode, index) => ({ value: index === 0 ? "" : mode, label: mode }));
	const mode = stringAttribute(node, "theme") ?? "";
	const resizeToPreset = (selectedId: string) => {
		const preset = FRAME_PRESETS.find((framePreset) => framePreset.id === selectedId);
		if (preset) edit((text) => setAttributes(text, path, { w: preset.w, h: preset.h }));
	};
	const changeLayoutGrid = (patch: Partial<LayoutGrid>) => {
		const { columns, gutter, margin } = { ...(layoutGrid ?? { columns: 12, gutter: 24, margin: 80 }), ...patch };
		setOrRemoveAttribute(path, "grid", `columns:${columns} gutter:${gutter} margin:${margin}`);
	};
	const addLayoutGrid = () => {
		const isMobile = width < MOBILE_BREAKPOINT_WIDTH;
		changeLayoutGrid(isMobile ? { margin: 16, gutter: 16, columns: 4 } : { margin: 80, gutter: 24, columns: 12 });
	};
	const removeLayoutGrid = () => setOrRemoveAttribute(path, "grid", null);
	const gridAction = layoutGrid ? <IconButton icon="Minus" title="Remove layout grid" onClick={removeLayoutGrid} /> : <IconButton icon="Plus" title="Add layout grid" onClick={addLayoutGrid} />;
	return (
		<>
			<PanelSection title="Frame" id="frame">
				<Select label="Frame size" value={presetId} options={FRAME_SIZE_OPTIONS} onChange={resizeToPreset} />
				<PositionRow path={path} node={node} />
				<Row className="two">
					<NumberInput label="W" value={width} min={1} onCommit={(value) => setOrRemoveAttribute(path, "w", value)} />
					<NumberInput label="H" value={height} min={1} onCommit={(value) => setOrRemoveAttribute(path, "h", value)} />
				</Row>
				<Row className="two">
					<LabeledField label="ID">
						<TextInput mono label="Frame id" value={frameId} onCommit={(value) => setOrRemoveAttribute(path, "id", value)} />
					</LabeledField>
					{hasModes && (
						<LabeledField label="Mode">
							<Select label="Variable mode" value={mode} options={modeOptions} onChange={(value) => setOrRemoveAttribute(path, "theme", value || null)} />
						</LabeledField>
					)}
				</Row>
			</PanelSection>
			<PanelSection title="Layout grid" id="grid" isUnset={!layoutGrid} actions={gridAction}>
				{layoutGrid && (
					<Row className="three">
						<NumberInput label="Col" title="Columns" value={layoutGrid.columns} min={1} onCommit={(columns) => changeLayoutGrid({ columns })} />
						<NumberInput label="Gut" title="Gutter" value={layoutGrid.gutter} min={0} onCommit={(gutter) => changeLayoutGrid({ gutter })} />
						<NumberInput label="Mar" title="Margin" value={layoutGrid.margin} min={0} onCommit={(margin) => changeLayoutGrid({ margin })} />
					</Row>
				)}
			</PanelSection>
		</>
	);
}

export function InstanceDesign({ path, node }: LayerDesignProps) {
	const project = useAtomValue(projectAtom);
	const componentDefinition = project.components.get(node.tag);
	const componentNames = [...project.components.keys()].sort();
	const componentOptions = componentNames.map((name) => ({ value: name, label: name }));
	const propDefinitions = componentDefinition?.props ?? [];
	const layerText = showsTypography(node) ? elementText(node) : undefined;
	const hasEditableText = layerText !== undefined;
	const swap = (componentName: string) => edit((text) => ({ text: swapComponent(text, path, componentName, LAYER_ATTRIBUTES), path }));
	return (
		<>
			<PanelSection title="Instance" id="instance">
				<Row>
					<Select label="Swap component" value={node.tag} options={componentOptions} onChange={swap} />
					<IconButton icon="Component" title="Go to main component" onClick={goToMainComponent} disabled={!componentDefinition} />
				</Row>
				{!componentDefinition && <div className="error-box">Component &lt;{node.tag}&gt; does not exist.</div>}
				{propDefinitions.map((propDefinition) => (
					<InstancePropField key={propDefinition.name} path={path} node={node} propDefinition={propDefinition} />
				))}
				{hasEditableText && (
					<LabeledField label="Text">
						<TextInput label="Text" value={layerText} onCommit={(value) => setLayerText(path, value)} />
					</LabeledField>
				)}
			</PanelSection>
			<DesignSections paths={[path]} node={node} />
		</>
	);
}

export function IconDesign({ path, node }: LayerDesignProps) {
	const [query, setQuery] = useState("");
	const classes = nodeClasses(node);
	const iconName = stringAttribute(node, "name") ?? "";
	const sizeClassName = classes.find((className) => /^size-/.test(className)) ?? "";
	const sizeUnits = /^size-(\d+(\.\d+)?)$/.exec(sizeClassName)?.[1];
	const sizePx = sizeUnits ? Number(sizeUnits) * 4 : 16;
	const iconNames = useMemo(() => iconNamesMatching(query).slice(0, 48), [query]);
	const layers = { classes, paths: [path] };
	const setSize = (px: number) => {
		const otherClasses = classes.filter((className) => !/^size-/.test(className));
		const nextSizeClass = spacingClass("size", px);
		edit((text) => setClasses(text, path, [...otherClasses, nextSizeClass]));
	};
	const tileProps = (tileIcon: IconName) => {
		const selectIcon = () => {
			const kebabName = iconKebabName(tileIcon);
			setOrRemoveAttribute(path, "name", kebabName);
		};
		return { title: tileIcon, onClick: selectIcon };
	};
	return (
		<>
			<PanelSection title="Icon" id="icon">
				<Row className="two">
					<LabeledField label="Name">
						<TextInput mono label="Icon name" value={iconName} onCommit={(value) => setOrRemoveAttribute(path, "name", value)} />
					</LabeledField>
					<NumberInput label="Size" value={sizePx} min={4} onCommit={setSize} />
				</Row>
				<input className="input" placeholder="Search lucide icons…" aria-label="Search icons" value={query} onChange={(event) => setQuery(event.target.value)} />
				<IconGrid iconNames={iconNames} tileProps={tileProps} />
			</PanelSection>
			<PanelSection title="Color" id="iconColor">
				<ColorField layers={layers} prefix="text" id="textColor" />
			</PanelSection>
		</>
	);
}

export function ElementDesign({ path, node }: LayerDesignProps) {
	const layerText = elementText(node);
	const hasEditableText = layerText !== undefined && elements(node.children).length === 0;
	const isImage = node.tag === "img";
	const tags = ELEMENT_TAGS.includes(node.tag) ? ELEMENT_TAGS : [node.tag, ...ELEMENT_TAGS];
	const tagOptions = tags.map((tag) => ({ value: tag, label: tag }));
	const name = stringAttribute(node, "name") ?? "";
	const imageSource = stringAttribute(node, "src") ?? "";
	const retag = (tag: string) => edit((text) => ({ text: setTag(text, path, tag), path }));
	return (
		<>
			<PanelSection title="Layer" id="layer">
				<Row className="two">
					<LabeledField label="Tag">
						<Select label="HTML tag" value={node.tag} options={tagOptions} onChange={retag} />
					</LabeledField>
					<LabeledField label="Name">
						<TextInput label="Layer name" placeholder={node.tag} value={name} onCommit={(value) => setOrRemoveAttribute(path, "name", value || null)} />
					</LabeledField>
				</Row>
				{hasEditableText && (
					<LabeledField label="Text">
						<TextInput label="Text" value={layerText} onCommit={(value) => setLayerText(path, value)} />
					</LabeledField>
				)}
				{isImage && (
					<LabeledField label="Source">
						<TextInput mono label="Image source" value={imageSource} onCommit={(value) => setOrRemoveAttribute(path, "src", value)} />
					</LabeledField>
				)}
			</PanelSection>
			<DesignSections paths={[path]} node={node} />
		</>
	);
}

export function SectionDesign({ path, node }: LayerDesignProps) {
	const name = stringAttribute(node, "name") ?? "";
	return (
		<PanelSection title="Section" id="section">
			<LabeledField label="Name">
				<TextInput label="Section name" value={name} onCommit={(value) => setOrRemoveAttribute(path, "name", value)} />
			</LabeledField>
			<PositionRow path={path} node={node} />
			<Row className="two">
				<button type="button" className="btn" onClick={() => addFrame(DESKTOP_PRESET)}>
					<Icon name="Monitor" /> Add desktop
				</button>
				<button type="button" className="btn" onClick={() => addFrame(MOBILE_PRESET)}>
					<Icon name="Smartphone" /> Add mobile
				</button>
			</Row>
		</PanelSection>
	);
}

function PositionRow({ path, node }: LayerDesignProps) {
	const x = numberAttribute(node, "x");
	const y = numberAttribute(node, "y");
	return (
		<Row className="two">
			<NumberInput label="X" value={x} onCommit={(value) => setOrRemoveAttribute(path, "x", value)} />
			<NumberInput label="Y" value={y} onCommit={(value) => setOrRemoveAttribute(path, "y", value)} />
		</Row>
	);
}

function InstancePropField({ path, node, propDefinition }: InstancePropFieldProps) {
	const { name, values, default: defaultValue } = propDefinition;
	const value = stringAttribute(node, name);
	const fieldValue = value ?? "";
	const shownValue = value ?? defaultValue;
	if (!values) {
		return (
			<LabeledField label={name}>
				<TextInput label={name} value={fieldValue} placeholder={defaultValue} onCommit={(nextValue) => setOrRemoveAttribute(path, name, nextValue || null)} />
			</LabeledField>
		);
	}
	const options = values.map((option) => ({ value: option, label: option === defaultValue ? `${option} (default)` : option }));
	return (
		<LabeledField label={name}>
			<Select label={name} value={shownValue} options={options} onChange={(nextValue) => setOrRemoveAttribute(path, name, nextValue === defaultValue ? null : nextValue)} />
		</LabeledField>
	);
}

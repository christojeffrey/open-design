import { useMemo, useState } from "react";
import { spacingClass } from "../../core/classes";
import { nodeClasses, insertNode, nodeSource, removeNode, replaceNode, setAttributes, setClasses, setText } from "../../core/edit";
import { ICONS, iconFileName } from "../../core/icons";
import { type ElementNode, type Path, numberAttribute, stringAttribute, childPath, elements, elementText } from "../../core/parse";
import { PAGE_SUFFIX } from "../../core/project";
import { LAYER_ATTRIBUTES } from "../../core/render";
import { frameModes } from "../../core/tokens";
import { COMPONENT_NAME, FRAME_PRESETS, addFrame, goToMainComponent } from "../actions";
import { goToLine } from "../Layers";
import { type LayoutGrid, parseGrid } from "../layout";
import { usePalette } from "../palette";
import { currentPage, edit, select, setPrefs, toast, useStore } from "../store";
import { Icon, IconButton, type IconName, NumberInput, PanelSection, Select, TextInput } from "../ui";
import { ClassList, DesignSections, hasText } from "./DesignSections";
import { ColorField, Labeled, Row, setOrRemove } from "./fields";

export function Header({ icon, iconClassName, title, kind, node, children }: { icon: IconName; iconClassName: string; title: string; kind: string; node: ElementNode; children?: React.ReactNode }) {
	const page = useStore(currentPage);
	const location = `${page?.name}${PAGE_SUFFIX}:${node.line}`;
	return (
		<div className="insp-head">
			<div className="insp-title">
				<Icon name={icon} className={iconClassName} />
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

export function FrameDesign({ path, node }: { path: Path; node: ElementNode }) {
	const system = useStore((state) => state.project.system);
	const width = numberAttribute(node, "w", 1440);
	const height = numberAttribute(node, "h", 900);
	const preset = FRAME_PRESETS.find((preset) => preset.w === width && preset.h === height)?.id ?? "";
	const grid = parseGrid(stringAttribute(node, "grid"));
	const modes = frameModes(system);
	const setGrid = (patch: Partial<LayoutGrid>) => {
		const next = { ...(grid ?? { columns: 12, gutter: 24, margin: 80 }), ...patch };
		setOrRemove(path, "grid", `columns:${next.columns} gutter:${next.gutter} margin:${next.margin}`);
	};
	return (
		<>
			<PanelSection title="Frame" id="frame">
				<Select
					label="Frame size"
					value={preset}
					options={[{ value: "", label: "Custom size" }, ...FRAME_PRESETS.map((preset) => ({ value: preset.id, label: `${preset.label} · ${preset.w} × ${preset.h}` }))]}
					onChange={(id) => {
						const preset = FRAME_PRESETS.find((framePreset) => framePreset.id === id);
						if (preset) edit((text) => setAttributes(text, path, { w: preset.w, h: preset.h }));
					}}
				/>
				<Row className="two">
					<NumberInput label="X" value={numberAttribute(node, "x")} onCommit={(value) => setOrRemove(path, "x", value)} />
					<NumberInput label="Y" value={numberAttribute(node, "y")} onCommit={(value) => setOrRemove(path, "y", value)} />
				</Row>
				<Row className="two">
					<NumberInput label="W" value={width} min={1} onCommit={(value) => setOrRemove(path, "w", value)} />
					<NumberInput label="H" value={height} min={1} onCommit={(value) => setOrRemove(path, "h", value)} />
				</Row>
				<Row className="two">
					<Labeled label="ID">
						<TextInput mono label="Frame id" value={stringAttribute(node, "id") ?? ""} onCommit={(value) => setOrRemove(path, "id", value)} />
					</Labeled>
					{modes.length > 1 && (
						<Labeled label="Mode">
							<Select label="Variable mode" value={stringAttribute(node, "theme") ?? ""} options={[{ value: "", label: modes[0] }, ...modes.slice(1).map((mode) => ({ value: mode, label: mode }))]} onChange={(value) => setOrRemove(path, "theme", value || null)} />
						</Labeled>
					)}
				</Row>
			</PanelSection>
			<PanelSection
				title="Layout grid"
				id="grid"
				empty={!grid}
				actions={grid ? <IconButton icon="Minus" title="Remove layout grid" onClick={() => setOrRemove(path, "grid", null)} /> : <IconButton icon="Plus" title="Add layout grid" onClick={() => setGrid({ margin: width < 600 ? 16 : 80, gutter: width < 600 ? 16 : 24, columns: width < 600 ? 4 : 12 })} />}
			>
				{grid && (
					<Row className="three">
						<NumberInput label="Col" title="Columns" value={grid.columns} min={1} onCommit={(value) => setGrid({ columns: value })} />
						<NumberInput label="Gut" title="Gutter" value={grid.gutter} min={0} onCommit={(value) => setGrid({ gutter: value })} />
						<NumberInput label="Mar" title="Margin" value={grid.margin} min={0} onCommit={(value) => setGrid({ margin: value })} />
					</Row>
				)}
			</PanelSection>
		</>
	);
}

export function ComponentDesign({ path, node }: { path: Path; node: ElementNode }) {
	const name = stringAttribute(node, "name") ?? "";
	const componentDefinition = useStore((state) => state.project.components.get(name));
	const children = elements(node.children);
	const [propName, setPropName] = useState("");
	const addVariant = () => {
		const prop = componentDefinition?.props.find((propDefinition) => propDefinition.values);
		const values = prop?.values;
		if (!prop || !values) return toast("Add a prop with values first, like size = sm md lg", "error");
		const used = new Set(children.filter((node) => node.tag === "Variant").map((node) => stringAttribute(node, prop.name)));
		const value = values.find((value) => !used.has(value) && value !== prop.default) ?? values[0];
		const index = children.filter((node) => node.tag === "Prop" || node.tag === "Variant").length;
		edit((text) => insertNode(text, path, index, `<Variant ${prop.name}="${value}" class="" />`));
	};
	return (
		<>
			<PanelSection title="Component" id="component">
				<Labeled label="Name">
					<TextInput label="Component name" value={name} onCommit={(value) => COMPONENT_NAME.test(value) ? setOrRemove(path, "name", value) : toast("Use PascalCase", "error")} />
				</Labeled>
				<p className="hint">Renaming does not rename its instances.</p>
			</PanelSection>
			<PanelSection title="Properties" id="props">
				{children.map((node, index) =>
					node.tag === "Prop" ? (
						<div key={index} className="prop-row">
							<button type="button" className="prop-name" onClick={() => select(childPath(path, index))}>
								<Icon name={stringAttribute(node, "values") ? "List" : "Type"} size={12} />
								{stringAttribute(node, "name")}
							</button>
							<span className="muted ellipsis">{stringAttribute(node, "values") ?? "text"}</span>
							<IconButton icon="X" title="Remove the prop" onClick={() => edit((text) => removeNode(text, childPath(path, index)))} />
						</div>
					) : null,
				)}
				<form
					className="row"
					onSubmit={(event) => {
						event.preventDefault();
						const [prop, ...values] = propName.trim().split(/\s*[=:]\s*|\s+/).filter(Boolean);
						if (!prop || !/^[a-z][\w-]*$/.test(prop)) return toast("Write the prop name, then its values: size = sm md lg", "error");
						const index = children.filter((node) => node.tag === "Prop").length;
						const markup = values.length ? `<Prop name="${prop}" values="${values.join(" ")}" default="${values[0]}" />` : `<Prop name="${prop}" default="${prop}" />`;
						edit((text) => insertNode(text, path, index, markup));
						setPropName("");
					}}
				>
					<input className="input" placeholder="size = sm md lg…" aria-label="New prop: name, then values" value={propName} onChange={(event) => setPropName(event.target.value)} />
					<button type="submit" className="btn">
						Add
					</button>
				</form>
			</PanelSection>
			<PanelSection title="Variants" id="variants" actions={<IconButton icon="Plus" title="Add variant" onClick={addVariant} />}>
				{children.map((node, index) => {
					if (node.tag !== "Variant") return null;
					const when = node.attributes.filter((attribute) => attribute.name !== "class");
					return (
						<div key={index} className="variant-row">
							<button type="button" className="variant-when" onClick={() => select(childPath(path, index))}>
								{when.map((attribute) => `${attribute.name}=${attribute.value}`).join(" · ")}
							</button>
							<TextInput mono label="Variant classes" value={stringAttribute(node, "class") ?? ""} onCommit={(value) => setOrRemove(childPath(path, index), "class", value)} placeholder="classes…" />
						</div>
					);
				})}
				{!children.some((node) => node.tag === "Variant") && <p className="hint">No variants. A variant adds classes when its props match.</p>}
			</PanelSection>
			<PanelSection title="Base layer" id="base">
				{children.map((node, index) =>
					node.tag === "Prop" || node.tag === "Variant" ? null : (
						<button key={index} type="button" className="btn wide" onClick={() => select(childPath(path, index))}>
							Style the base &lt;{node.tag}&gt;
						</button>
					),
				)}
			</PanelSection>
		</>
	);
}

export function PropDesign({ path, node }: { path: Path; node: ElementNode }) {
	return (
		<PanelSection title="Prop" id="prop">
			<Labeled label="Name">
				<TextInput label="Prop name" value={stringAttribute(node, "name") ?? ""} onCommit={(value) => setOrRemove(path, "name", value)} />
			</Labeled>
			<Labeled label="Values">
				<TextInput label="Values, separated by spaces" placeholder="text prop…" value={stringAttribute(node, "values") ?? ""} onCommit={(value) => setOrRemove(path, "values", value || null)} />
			</Labeled>
			<Labeled label="Default">
				<TextInput label="Default value" value={stringAttribute(node, "default") ?? ""} onCommit={(value) => setOrRemove(path, "default", value || null)} />
			</Labeled>
		</PanelSection>
	);
}

export function VariantDesign({ path, node }: { path: Path; node: ElementNode }) {
	const when = node.attributes.filter((attribute) => attribute.name !== "class");
	return (
		<>
			<PanelSection title="When" id="when">
				{when.map((attribute) => (
					<Labeled key={attribute.name} label={attribute.name}>
						<TextInput label={attribute.name} value={String(attribute.value)} onCommit={(value) => setOrRemove(path, attribute.name, value)} />
					</Labeled>
				))}
			</PanelSection>
			<ClassList path={path} classes={nodeClasses(node)} shown={nodeClasses(node)} title="Classes when it matches" id="variant-classes" />
		</>
	);
}

export function InstanceDesign({ path, node }: { path: Path; node: ElementNode }) {
	const project = useStore((state) => state.project);
	const componentDefinition = project.components.get(node.tag);
	const swap = (to: string) =>
		edit((text) => {
			const keep = node.attributes.filter((attribute) => LAYER_ATTRIBUTES.includes(attribute.name));
			const attributesMarkup = keep.map((attribute) => (attribute.value === true ? ` ${attribute.name}` : ` ${attribute.name}="${attribute.value}"`)).join("");
			const inner = elementText(node);
			return { source: replaceNode(text, path, inner !== undefined ? `<${to}${attributesMarkup}>${inner}</${to}>` : `<${to}${attributesMarkup} />`), path };
		});
	return (
		<>
			<PanelSection title="Instance" id="instance">
				<Row>
					<Select label="Swap component" value={node.tag} options={[...project.components.keys()].sort().map((name) => ({ value: name, label: name }))} onChange={swap} />
					<IconButton icon="Component" title="Go to main component" onClick={goToMainComponent} disabled={!componentDefinition} />
				</Row>
				{!componentDefinition && <div className="error-box">Component &lt;{node.tag}&gt; does not exist.</div>}
				{componentDefinition?.props.map((propDefinition) =>
					propDefinition.values ? (
						<Labeled key={propDefinition.name} label={propDefinition.name}>
							<Select
								label={propDefinition.name}
								value={stringAttribute(node, propDefinition.name) ?? propDefinition.default}
								options={propDefinition.values.map((propValue) => ({ value: propValue, label: propValue === propDefinition.default ? `${propValue} (default)` : propValue }))}
								onChange={(value) => setOrRemove(path, propDefinition.name, value === propDefinition.default ? null : value)}
							/>
						</Labeled>
					) : (
						<Labeled key={propDefinition.name} label={propDefinition.name}>
							<TextInput label={propDefinition.name} value={stringAttribute(node, propDefinition.name) ?? ""} placeholder={propDefinition.default} onCommit={(value) => setOrRemove(path, propDefinition.name, value || null)} />
						</Labeled>
					),
				)}
				{hasText(node) && elementText(node) !== undefined && (
					<Labeled label="Text">
						<TextInput label="Text" value={elementText(node) ?? ""} onCommit={(value) => edit((source) => setText(source, path, value))} />
					</Labeled>
				)}
			</PanelSection>
			<DesignSections paths={[path]} node={node} />
		</>
	);
}

export function IconDesign({ path, node }: { path: Path; node: ElementNode }) {
	const palette = usePalette();
	const [query, setQuery] = useState("");
	const classes = nodeClasses(node);
	const size = /^size-(\d+(\.\d+)?)$/.exec(classes.find((className) => /^size-/.test(className)) ?? "")?.[1];
	const names = useMemo(() => {
		const search = query.toLowerCase().replace(/[\s-]/g, "");
		return [...ICONS.keys()].filter((name) => name.toLowerCase().includes(search)).slice(0, 48);
	}, [query]);
	return (
		<>
			<PanelSection title="Icon" id="icon">
				<Row className="two">
					<Labeled label="Name">
						<TextInput mono label="Icon name" value={stringAttribute(node, "name") ?? ""} onCommit={(value) => setOrRemove(path, "name", value)} />
					</Labeled>
					<NumberInput label="Size" value={size ? Number(size) * 4 : 16} min={4} onCommit={(value) => edit((text) => setClasses(text, path, [...classes.filter((className) => !/^size-/.test(className)), spacingClass("size", value)]))} />
				</Row>
				<input className="input" placeholder="Search lucide icons…" aria-label="Search icons" value={query} onChange={(event) => setQuery(event.target.value)} />
				<div className="icon-grid">
					{names.map((iconName) => (
						<button key={iconName} type="button" title={iconName} onClick={() => setOrRemove(path, "name", iconFileName(iconName))}>
							<Icon name={iconName} size={16} />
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

export function ElementDesign({ path, node }: { path: Path; node: ElementNode }) {
	const text = elementText(node);
	const retag = (tag: string) =>
		edit((source) => {
			const markup = nodeSource(source, path).replace(new RegExp(`^<${node.tag}\\b`), `<${tag}`).replace(new RegExp(`</${node.tag}>$`), `</${tag}>`);
			return { source: replaceNode(source, path, markup), path };
		});
	return (
		<>
			<PanelSection title="Layer" id="layer">
				<Row className="two">
					<Labeled label="Tag">
						<Select label="HTML tag" value={node.tag} options={(ELEMENT_TAGS.includes(node.tag) ? ELEMENT_TAGS : [node.tag, ...ELEMENT_TAGS]).map((tag) => ({ value: tag, label: tag }))} onChange={retag} />
					</Labeled>
					<Labeled label="Name">
						<TextInput label="Layer name" placeholder={node.tag} value={stringAttribute(node, "name") ?? ""} onCommit={(value) => setOrRemove(path, "name", value || null)} />
					</Labeled>
				</Row>
				{text !== undefined && elements(node.children).length === 0 && (
					<Labeled label="Text">
						<TextInput label="Text" value={text} onCommit={(value) => edit((source) => setText(source, path, value))} />
					</Labeled>
				)}
				{node.tag === "img" && (
					<Labeled label="Source">
						<TextInput mono label="Image source" value={stringAttribute(node, "src") ?? ""} onCommit={(value) => setOrRemove(path, "src", value)} />
					</Labeled>
				)}
			</PanelSection>
			<DesignSections paths={[path]} node={node} />
		</>
	);
}

export function SectionDesign({ path, node }: { path: Path; node: ElementNode }) {
	return (
		<PanelSection title="Section" id="section">
			<Labeled label="Name">
				<TextInput label="Section name" value={stringAttribute(node, "name") ?? ""} onCommit={(value) => setOrRemove(path, "name", value)} />
			</Labeled>
			<Row className="two">
				<NumberInput label="X" value={numberAttribute(node, "x")} onCommit={(value) => setOrRemove(path, "x", value)} />
				<NumberInput label="Y" value={numberAttribute(node, "y")} onCommit={(value) => setOrRemove(path, "y", value)} />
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
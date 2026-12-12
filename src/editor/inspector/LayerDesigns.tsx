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
	const system = useStore((s) => s.project.system);
	const w = numberAttribute(node, "w", 1440);
	const h = numberAttribute(node, "h", 900);
	const preset = FRAME_PRESETS.find((p) => p.w === w && p.h === h)?.id ?? "";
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
					options={[{ value: "", label: "Custom size" }, ...FRAME_PRESETS.map((p) => ({ value: p.id, label: `${p.label} · ${p.w} × ${p.h}` }))]}
					onChange={(id) => {
						const p = FRAME_PRESETS.find((f) => f.id === id);
						if (p) edit((text) => setAttributes(text, path, { w: p.w, h: p.h }));
					}}
				/>
				<Row className="two">
					<NumberInput label="X" value={numberAttribute(node, "x")} onCommit={(n) => setOrRemove(path, "x", n)} />
					<NumberInput label="Y" value={numberAttribute(node, "y")} onCommit={(n) => setOrRemove(path, "y", n)} />
				</Row>
				<Row className="two">
					<NumberInput label="W" value={w} min={1} onCommit={(n) => setOrRemove(path, "w", n)} />
					<NumberInput label="H" value={h} min={1} onCommit={(n) => setOrRemove(path, "h", n)} />
				</Row>
				<Row className="two">
					<Labeled label="ID">
						<TextInput mono label="Frame id" value={stringAttribute(node, "id") ?? ""} onCommit={(v) => setOrRemove(path, "id", v)} />
					</Labeled>
					{modes.length > 1 && (
						<Labeled label="Mode">
							<Select label="Variable mode" value={stringAttribute(node, "theme") ?? ""} options={[{ value: "", label: modes[0] }, ...modes.slice(1).map((m) => ({ value: m, label: m }))]} onChange={(v) => setOrRemove(path, "theme", v || null)} />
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

export function ComponentDesign({ path, node }: { path: Path; node: ElementNode }) {
	const name = stringAttribute(node, "name") ?? "";
	const componentDefinition = useStore((s) => s.project.components.get(name));
	const children = elements(node.children);
	const [propName, setPropName] = useState("");
	const addVariant = () => {
		const prop = componentDefinition?.props.find((p) => p.values);
		const values = prop?.values;
		if (!prop || !values) return toast("Add a prop with values first, like size = sm md lg", "error");
		const used = new Set(children.filter((c) => c.tag === "Variant").map((c) => stringAttribute(c, prop.name)));
		const value = values.find((v) => !used.has(v) && v !== prop.default) ?? values[0];
		const index = children.filter((c) => c.tag === "Prop" || c.tag === "Variant").length;
		edit((text) => insertNode(text, path, index, `<Variant ${prop.name}="${value}" class="" />`));
	};
	return (
		<>
			<PanelSection title="Component" id="component">
				<Labeled label="Name">
					<TextInput label="Component name" value={name} onCommit={(v) => COMPONENT_NAME.test(v) ? setOrRemove(path, "name", v) : toast("Use PascalCase", "error")} />
				</Labeled>
				<p className="hint">Renaming does not rename its instances.</p>
			</PanelSection>
			<PanelSection title="Properties" id="props">
				{children.map((c, i) =>
					c.tag === "Prop" ? (
						<div key={i} className="prop-row">
							<button type="button" className="prop-name" onClick={() => select(childPath(path, i))}>
								<Icon name={stringAttribute(c, "values") ? "List" : "Type"} size={12} />
								{stringAttribute(c, "name")}
							</button>
							<span className="muted ellipsis">{stringAttribute(c, "values") ?? "text"}</span>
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
					const when = c.attributes.filter((a) => a.name !== "class");
					return (
						<div key={i} className="variant-row">
							<button type="button" className="variant-when" onClick={() => select(childPath(path, i))}>
								{when.map((a) => `${a.name}=${a.value}`).join(" · ")}
							</button>
							<TextInput mono label="Variant classes" value={stringAttribute(c, "class") ?? ""} onCommit={(v) => setOrRemove(childPath(path, i), "class", v)} placeholder="classes…" />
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

export function PropDesign({ path, node }: { path: Path; node: ElementNode }) {
	return (
		<PanelSection title="Prop" id="prop">
			<Labeled label="Name">
				<TextInput label="Prop name" value={stringAttribute(node, "name") ?? ""} onCommit={(v) => setOrRemove(path, "name", v)} />
			</Labeled>
			<Labeled label="Values">
				<TextInput label="Values, separated by spaces" placeholder="text prop…" value={stringAttribute(node, "values") ?? ""} onCommit={(v) => setOrRemove(path, "values", v || null)} />
			</Labeled>
			<Labeled label="Default">
				<TextInput label="Default value" value={stringAttribute(node, "default") ?? ""} onCommit={(v) => setOrRemove(path, "default", v || null)} />
			</Labeled>
		</PanelSection>
	);
}

export function VariantDesign({ path, node }: { path: Path; node: ElementNode }) {
	const when = node.attributes.filter((a) => a.name !== "class");
	return (
		<>
			<PanelSection title="When" id="when">
				{when.map((a) => (
					<Labeled key={a.name} label={a.name}>
						<TextInput label={a.name} value={String(a.value)} onCommit={(v) => setOrRemove(path, a.name, v)} />
					</Labeled>
				))}
			</PanelSection>
			<ClassList path={path} classes={nodeClasses(node)} shown={nodeClasses(node)} title="Classes when it matches" id="variant-classes" />
		</>
	);
}

export function InstanceDesign({ path, node }: { path: Path; node: ElementNode }) {
	const project = useStore((s) => s.project);
	const componentDefinition = project.components.get(node.tag);
	const swap = (to: string) =>
		edit((text) => {
			const keep = node.attributes.filter((a) => LAYER_ATTRIBUTES.includes(a.name));
			const attributesMarkup = keep.map((a) => (a.value === true ? ` ${a.name}` : ` ${a.name}="${a.value}"`)).join("");
			const inner = elementText(node);
			return { source: replaceNode(text, path, inner !== undefined ? `<${to}${attributesMarkup}>${inner}</${to}>` : `<${to}${attributesMarkup} />`), path };
		});
	return (
		<>
			<PanelSection title="Instance" id="instance">
				<Row>
					<Select label="Swap component" value={node.tag} options={[...project.components.keys()].sort().map((n) => ({ value: n, label: n }))} onChange={swap} />
					<IconButton icon="Component" title="Go to main component" onClick={goToMainComponent} disabled={!componentDefinition} />
				</Row>
				{!componentDefinition && <div className="error-box">Component &lt;{node.tag}&gt; does not exist.</div>}
				{componentDefinition?.props.map((p) =>
					p.values ? (
						<Labeled key={p.name} label={p.name}>
							<Select
								label={p.name}
								value={stringAttribute(node, p.name) ?? p.default}
								options={p.values.map((v) => ({ value: v, label: v === p.default ? `${v} (default)` : v }))}
								onChange={(v) => setOrRemove(path, p.name, v === p.default ? null : v)}
							/>
						</Labeled>
					) : (
						<Labeled key={p.name} label={p.name}>
							<TextInput label={p.name} value={stringAttribute(node, p.name) ?? ""} placeholder={p.default} onCommit={(v) => setOrRemove(path, p.name, v || null)} />
						</Labeled>
					),
				)}
				{hasText(node) && elementText(node) !== undefined && (
					<Labeled label="Text">
						<TextInput label="Text" value={elementText(node) ?? ""} onCommit={(v) => edit((source) => setText(source, path, v))} />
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
						<TextInput mono label="Icon name" value={stringAttribute(node, "name") ?? ""} onCommit={(v) => setOrRemove(path, "name", v)} />
					</Labeled>
					<NumberInput label="Size" value={size ? Number(size) * 4 : 16} min={4} onCommit={(n) => edit((text) => setClasses(text, path, [...classes.filter((c) => !/^size-/.test(c)), spacingClass("size", n)]))} />
				</Row>
				<input className="input" placeholder="Search lucide icons…" aria-label="Search icons" value={query} onChange={(e) => setQuery(e.target.value)} />
				<div className="icon-grid">
					{names.map((n) => (
						<button key={n} type="button" title={n} onClick={() => setOrRemove(path, "name", iconFileName(n))}>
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
						<Select label="HTML tag" value={node.tag} options={(ELEMENT_TAGS.includes(node.tag) ? ELEMENT_TAGS : [node.tag, ...ELEMENT_TAGS]).map((t) => ({ value: t, label: t }))} onChange={retag} />
					</Labeled>
					<Labeled label="Name">
						<TextInput label="Layer name" placeholder={node.tag} value={stringAttribute(node, "name") ?? ""} onCommit={(v) => setOrRemove(path, "name", v || null)} />
					</Labeled>
				</Row>
				{text !== undefined && elements(node.children).length === 0 && (
					<Labeled label="Text">
						<TextInput label="Text" value={text} onCommit={(v) => edit((source) => setText(source, path, v))} />
					</Labeled>
				)}
				{node.tag === "img" && (
					<Labeled label="Source">
						<TextInput mono label="Image source" value={stringAttribute(node, "src") ?? ""} onCommit={(v) => setOrRemove(path, "src", v)} />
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
				<TextInput label="Section name" value={stringAttribute(node, "name") ?? ""} onCommit={(v) => setOrRemove(path, "name", v)} />
			</Labeled>
			<Row className="two">
				<NumberInput label="X" value={numberAttribute(node, "x")} onCommit={(n) => setOrRemove(path, "x", n)} />
				<NumberInput label="Y" value={numberAttribute(node, "y")} onCommit={(n) => setOrRemove(path, "y", n)} />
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
import { useAtomValue } from "jotai";
import { type SyntheticEvent, useState } from "react";
import { nodeClasses, insertNode, removeNode } from "../../core/edit";
import { attributesExceptClass, stringAttribute, childPath, elements, COMPONENT_NAME_PATTERN } from "../../core/parse";
import { edit } from "../page-edits";
import { projectAtom, select } from "../project.atoms";
import { toast } from "../ui.atoms";
import { Icon, IconButton, LabeledField, PanelSection, TextInput } from "../ui";
import { setOrRemoveAttribute } from "./class-edits";
import type { ComponentChildrenProps, VariantsSectionProps } from "./component-design.types";
import { parsePropInput, propMarkup, variantMarkup } from "./component-markup";
import { ClassListSection } from "./design-sections";
import type { LayerDesignProps } from "./layer-designs.types";

export function ComponentDesign({ path, node }: LayerDesignProps) {
	const name = stringAttribute(node, "name") ?? "";
	const componentDefinition = useAtomValue(projectAtom).components.get(name);
	const children = elements(node.children);
	const rename = (newName: string) => {
		if (!COMPONENT_NAME_PATTERN.test(newName)) return toast("Use PascalCase", "error");
		setOrRemoveAttribute(path, "name", newName);
	};
	return (
		<>
			<PanelSection title="Component" id="component">
				<LabeledField label="Name">
					<TextInput label="Component name" value={name} onCommit={rename} />
				</LabeledField>
				<p className="hint">Renaming does not rename its instances.</p>
			</PanelSection>
			<PropertiesSection path={path} children={children} />
			<VariantsSection path={path} children={children} componentDefinition={componentDefinition} />
			<BaseLayerSection path={path} children={children} />
		</>
	);
}

export function PropDesign({ path, node }: LayerDesignProps) {
	const name = stringAttribute(node, "name") ?? "";
	const values = stringAttribute(node, "values") ?? "";
	const defaultValue = stringAttribute(node, "default") ?? "";
	return (
		<PanelSection title="Prop" id="prop">
			<LabeledField label="Name">
				<TextInput label="Prop name" value={name} onCommit={(value) => setOrRemoveAttribute(path, "name", value)} />
			</LabeledField>
			<LabeledField label="Values">
				<TextInput label="Values, separated by spaces" placeholder="text prop…" value={values} onCommit={(value) => setOrRemoveAttribute(path, "values", value || null)} />
			</LabeledField>
			<LabeledField label="Default">
				<TextInput label="Default value" value={defaultValue} onCommit={(value) => setOrRemoveAttribute(path, "default", value || null)} />
			</LabeledField>
		</PanelSection>
	);
}

export function VariantDesign({ path, node }: LayerDesignProps) {
	const conditions = attributesExceptClass(node);
	const rows = conditions.map(({ name, value }) => ({ name, text: String(value) }));
	const classes = nodeClasses(node);
	return (
		<>
			<PanelSection title="When" id="when">
				{rows.map((row) => (
					<LabeledField key={row.name} label={row.name}>
						<TextInput label={row.name} value={row.text} onCommit={(value) => setOrRemoveAttribute(path, row.name, value)} />
					</LabeledField>
				))}
			</PanelSection>
			<ClassListSection path={path} classes={classes} chipClasses={classes} title="Classes when it matches" id="variant-classes" />
		</>
	);
}

function PropertiesSection({ path, children }: ComponentChildrenProps) {
	const [propInput, setPropInput] = useState("");
	const rows = children.flatMap((child, index) => {
		if (child.tag !== "Prop") return [];
		const values = stringAttribute(child, "values");
		const icon = values ? ("List" as const) : ("Type" as const);
		const name = stringAttribute(child, "name");
		return [{ index, path: childPath(path, index), icon, name, valuesText: values ?? "text" }];
	});
	const removeProp = (propPath: string) => edit((text) => removeNode(text, propPath));
	const addProp = (event: SyntheticEvent) => {
		event.preventDefault();
		const prop = parsePropInput(propInput);
		if (!prop) return toast("Write the prop name, then its values: size = sm md lg", "error");
		const index = children.filter((child) => child.tag === "Prop").length;
		const markup = propMarkup(prop);
		edit((text) => insertNode(text, path, index, markup));
		setPropInput("");
	};
	return (
		<PanelSection title="Properties" id="props">
			{rows.map((row) => (
				<div key={row.index} className="prop-row">
					<button type="button" className="prop-name" onClick={() => select(row.path)}>
						<Icon name={row.icon} size={12} />
						{row.name}
					</button>
					<span className="muted ellipsis">{row.valuesText}</span>
					<IconButton icon="X" title="Remove the prop" onClick={() => removeProp(row.path)} />
				</div>
			))}
			<form className="row" onSubmit={addProp}>
				<input className="input" placeholder="size = sm md lg…" aria-label="New prop: name, then values" value={propInput} onChange={(event) => setPropInput(event.target.value)} />
				<button type="submit" className="btn">
					Add
				</button>
			</form>
		</PanelSection>
	);
}

function VariantsSection({ path, children, componentDefinition }: VariantsSectionProps) {
	const rows = children.flatMap((child, index) => {
		if (child.tag !== "Variant") return [];
		const conditions = attributesExceptClass(child);
		const label = conditions.map((attribute) => `${attribute.name}=${attribute.value}`).join(" · ");
		const classText = stringAttribute(child, "class") ?? "";
		return [{ index, path: childPath(path, index), label, classText }];
	});
	const hasNoVariants = rows.length === 0;
	const addVariant = () => {
		const prop = componentDefinition?.props.find((propDefinition) => propDefinition.values);
		const values = prop?.values;
		if (!prop || !values) return toast("Add a prop with values first, like size = sm md lg", "error");
		const variants = children.filter((child) => child.tag === "Variant");
		const usedValueList = variants.map((variant) => stringAttribute(variant, prop.name));
		const usedValues = new Set(usedValueList);
		const value = values.find((candidate) => !usedValues.has(candidate) && candidate !== prop.default) ?? values[0];
		const index = children.filter((child) => child.tag === "Prop" || child.tag === "Variant").length;
		const markup = variantMarkup(prop.name, value);
		edit((text) => insertNode(text, path, index, markup));
	};
	return (
		<PanelSection title="Variants" id="variants" actions={<IconButton icon="Plus" title="Add variant" onClick={addVariant} />}>
			{rows.map((row) => (
				<div key={row.index} className="variant-row">
					<button type="button" className="variant-when" onClick={() => select(row.path)}>
						{row.label}
					</button>
					<TextInput mono label="Variant classes" value={row.classText} onCommit={(value) => setOrRemoveAttribute(row.path, "class", value)} placeholder="classes…" />
				</div>
			))}
			{hasNoVariants && <p className="hint">No variants. A variant adds classes when its props match.</p>}
		</PanelSection>
	);
}

function BaseLayerSection({ path, children }: ComponentChildrenProps) {
	const baseLayers = children.flatMap((child, index) => (child.tag === "Prop" || child.tag === "Variant" ? [] : [{ index, path: childPath(path, index), tag: child.tag }]));
	return (
		<PanelSection title="Base layer" id="base">
			{baseLayers.map((layer) => (
				<button key={layer.index} type="button" className="btn wide" onClick={() => select(layer.path)}>
					Style the base &lt;{layer.tag}&gt;
				</button>
			))}
		</PanelSection>
	);
}

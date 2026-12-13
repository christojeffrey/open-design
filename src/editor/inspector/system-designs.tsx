import { useAtomValue } from "jotai";
import { nodeClasses } from "../../core/edit";
import type { IconName } from "../../core/icons";
import { stringAttribute, isWithin } from "../../core/parse";
import { TOKEN_NAME, VARIABLE_TYPES, type VariableType, variableType } from "../../core/tokens";
import { projectAtom, select } from "../project.atoms";
import { TOKEN_NAME_RULE, addMode, addVariable, removeMode, setVariable } from "../system";
import { Icon, LabeledField, PanelSection, Row, Select, Swatch, TextInput } from "../ui";
import { toast } from "../ui.atoms";
import type { SelectOption } from "../ui.types";
import { setOrRemoveAttribute } from "./class-edits";
import { AttributesSection, OtherClassesSection, TypographySection } from "./design-sections";
import type { LayerDesignProps } from "./layer-designs.types";
import type { ValueInputProps, VariableRowProps } from "./system-designs.types";

/** A color variable shows its swatch instead. */
const VARIABLE_ICONS: Record<Exclude<VariableType, "color">, IconName> = { length: "Ruler", font: "Type", number: "Hash", string: "Hash" };
const TYPE_OPTIONS: SelectOption[] = VARIABLE_TYPES.map((type) => ({ value: type, label: type }));
const NEW_VARIABLE_OPTIONS: SelectOption[] = [{ value: "", label: "Add variable…" }, ...TYPE_OPTIONS];

export function CollectionDesign({ path, node }: LayerDesignProps) {
	const { system } = useAtomValue(projectAtom);
	const collection = system.collections.find((candidate) => candidate.path === path);
	if (!collection) return null;
	const modeChips = collection.modes.map((mode, index) => ({ mode, isDefault: index === 0 }));
	const canRemoveMode = collection.modes.length > 1;
	const addVariableOfType = (option: string) => {
		const type = variableType(option);
		if (type) addVariable(path, type);
	};
	const skippedAttributes = new Set(["modes"]);
	return (
		<>
			<PanelSection title="Collection" id="collection">
				<LabeledField label="Name">
					<TextInput label="Collection name" value={collection.name} onCommit={(value) => setOrRemoveAttribute(path, "name", value)} />
				</LabeledField>
				<div className="chips">
					{modeChips.map(({ mode, isDefault }) => (
						<span key={mode} className="chip">
							{mode}
							{isDefault && <span className="muted"> · default</span>}
							{canRemoveMode && (
								<button type="button" title={`Remove mode ${mode}`} aria-label={`Remove mode ${mode}`} onClick={() => removeMode(path, mode)}>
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
				{collection.variables.map((variable) => (
					<VariableRow key={variable.path} variable={variable} modes={collection.modes} />
				))}
				<Row>
					<Select label="New variable type" value="" options={NEW_VARIABLE_OPTIONS} onChange={addVariableOfType} />
				</Row>
			</PanelSection>
			<AttributesSection path={path} node={node} skip={skippedAttributes} />
		</>
	);
}

export function VariableDesign({ path, node }: LayerDesignProps) {
	const { system } = useAtomValue(projectAtom);
	const collection = system.collections.find((candidate) => isWithin(path, candidate.path));
	const variable = collection?.variables.find((candidate) => candidate.path === path);
	if (!collection || !variable) return null;
	const modeFields = collection.modes.map((mode) => ({ mode, label: mode === "value" ? "Value" : mode }));
	const usage = variable.type === "color" ? `bg-${variable.name}` : `var(--${variable.name})`;
	const skippedAttributes = new Set(["type", "value", ...collection.modes]);
	const rename = (name: string) => {
		if (!TOKEN_NAME.test(name)) return toast(TOKEN_NAME_RULE, "error");
		setOrRemoveAttribute(path, "name", name);
	};
	return (
		<PanelSection title="Variable" id="variable">
			<Row className="two">
				<LabeledField label="Name">
					<TextInput mono label="Variable name" value={variable.name} onCommit={rename} />
				</LabeledField>
				<LabeledField label="Type">
					<Select label="Variable type" value={variable.type} options={TYPE_OPTIONS} onChange={(type) => setOrRemoveAttribute(path, "type", type)} />
				</LabeledField>
			</Row>
			{modeFields.map(({ mode, label }) => (
				<LabeledField key={mode} label={label}>
					<ValueInput type={variable.type} label={mode} value={variable.values[mode]} onCommit={(value) => setVariable(path, { [mode]: value })} />
				</LabeledField>
			))}
			<p className="hint">
				Use it as <code>{usage}</code>. Changes show in every frame.
			</p>
			<AttributesSection path={path} node={node} skip={skippedAttributes} />
		</PanelSection>
	);
}

export function TextStyleDesign({ path, node }: LayerDesignProps) {
	const classes = nodeClasses(node);
	const name = stringAttribute(node, "name");
	const nameText = name ?? "";
	const layers = { classes, paths: [path] };
	return (
		<>
			<PanelSection title="Text style" id="textstyle">
				<LabeledField label="Name">
					<TextInput mono label="Text style name" value={nameText} onCommit={(value) => setOrRemoveAttribute(path, "name", value)} />
				</LabeledField>
				<p className="hint">
					Use it as <code>type-{name}</code>.
				</p>
			</PanelSection>
			<TypographySection layers={layers} textStyleNames={[]} />
			<OtherClassesSection path={path} classes={classes} />
		</>
	);
}

function VariableRow({ variable, modes }: VariableRowProps) {
	const marker = variable.type === "color" ? <Swatch color={variable.values[modes[0]]} /> : <Icon name={VARIABLE_ICONS[variable.type]} size={12} />;
	return (
		<div className="variable-row">
			<button type="button" className="variable-name" onClick={() => select(variable.path)}>
				{marker}
				{variable.name}
			</button>
			{modes.map((mode) => (
				<ValueInput key={mode} type={variable.type} label={`${variable.name} ${mode}`} value={variable.values[mode]} onCommit={(value) => setVariable(variable.path, { [mode]: value })} />
			))}
		</div>
	);
}

function ValueInput({ type, value, onCommit, label }: ValueInputProps) {
	const isColor = type === "color";
	const pickerColor = /^#[0-9a-f]{6}$/i.test(value) ? value : "#888888";
	const wellStyle = { background: value || undefined };
	return (
		<div className="value-input">
			{isColor && (
				<label className="color-well" title="Pick a color" style={wellStyle}>
					<input type="color" aria-label={`${label} color`} value={pickerColor} onChange={(event) => onCommit(event.target.value)} />
				</label>
			)}
			<TextInput mono label={label} value={value} onCommit={onCommit} />
		</div>
	);
}

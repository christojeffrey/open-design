import { useAtomValue } from "jotai";
import { nodeClasses } from "../../core/edit";
import { type ElementNode, type Path, stringAttribute, isWithin } from "../../core/parse";
import { TOKEN_NAME, VARIABLE_TYPES, type VariableType, variableType } from "../../core/tokens";
import { usePalette } from "../palette";
import { projectAtom, select } from "../project.atoms";
import { toast } from "../ui.atoms";
import { TOKEN_NAME_RULE, addMode, addVariable, removeMode, setVariable } from "../system";
import { Icon, PanelSection, Select, Swatch, TextInput } from "../ui";
import { Attributes, OtherClasses, TypographySection } from "./design-sections";
import { Labeled, Row, setOrRemove } from "./fields";

function ValueInput({ type, value, onCommit, label }: { type: VariableType; value: string; onCommit: (value: string) => void; label: string }) {
	const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : null;
	return (
		<div className="value-input">
			{type === "color" && (
				<label className="color-well" title="Pick a color" style={{ background: value || undefined }}>
					<input type="color" aria-label={`${label} color`} value={hex ?? "#888888"} onChange={(event) => onCommit(event.target.value)} />
				</label>
			)}
			<TextInput mono label={label} value={value} onCommit={onCommit} />
		</div>
	);
}

export function CollectionDesign({ path, node }: { path: Path; node: ElementNode }) {
	const { system } = useAtomValue(projectAtom);
	const collection = system.collections.find((collection) => collection.path === path);
	if (!collection) return null;
	return (
		<>
			<PanelSection title="Collection" id="collection">
				<Labeled label="Name">
					<TextInput label="Collection name" value={collection.name} onCommit={(value) => setOrRemove(path, "name", value)} />
				</Labeled>
				<div className="chips">
					{collection.modes.map((modeName, index) => (
						<span key={modeName} className="chip">
							{modeName}
							{index === 0 && <span className="muted"> · default</span>}
							{collection.modes.length > 1 && (
								<button type="button" title={`Remove mode ${modeName}`} aria-label={`Remove mode ${modeName}`} onClick={() => removeMode(path, modeName)}>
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
				{collection.variables.map((collectionVariable) => (
					<div key={collectionVariable.path} className="variable-row">
						<button type="button" className="variable-name" onClick={() => select(collectionVariable.path)}>
							{collectionVariable.type === "color" ? <Swatch color={collectionVariable.values[collection.modes[0]]} /> : <Icon name={collectionVariable.type === "length" ? "Ruler" : collectionVariable.type === "font" ? "Type" : "Hash"} size={12} />}
							{collectionVariable.name}
						</button>
						{collection.modes.map((mode) => (
							<ValueInput key={mode} type={collectionVariable.type} label={`${collectionVariable.name} ${mode}`} value={collectionVariable.values[mode]} onCommit={(value) => setVariable(collectionVariable.path, { [mode]: value })} />
						))}
					</div>
				))}
				<Row>
					<Select label="New variable type" value="" options={[{ value: "", label: "Add variable…" }, ...VARIABLE_TYPES.map((variableType) => ({ value: variableType, label: variableType }))]} onChange={(typeOption) => {
							const type = variableType(typeOption);
							if (type) addVariable(path, type);
						}} />
				</Row>
			</PanelSection>
			<Attributes path={path} node={node} skip={new Set(["modes"])} />
		</>
	);
}

export function VariableDesign({ path, node }: { path: Path; node: ElementNode }) {
	const { system } = useAtomValue(projectAtom);
	const collection = system.collections.find((collection) => isWithin(path, collection.path));
	const variable = collection?.variables.find((variable) => variable.path === path);
	if (!collection || !variable) return null;
	return (
		<PanelSection title="Variable" id="variable">
			<Row className="two">
				<Labeled label="Name">
					<TextInput mono label="Variable name" value={variable.name} onCommit={(value) => (TOKEN_NAME.test(value) ? setOrRemove(path, "name", value) : toast(TOKEN_NAME_RULE, "error"))} />
				</Labeled>
				<Labeled label="Type">
					<Select label="Variable type" value={variable.type} options={VARIABLE_TYPES.map((variableType) => ({ value: variableType, label: variableType }))} onChange={(variableType) => setOrRemove(path, "type", variableType)} />
				</Labeled>
			</Row>
			{collection.modes.map((mode) => (
				<Labeled key={mode} label={mode === "value" ? "Value" : mode}>
					<ValueInput type={variable.type} label={mode} value={variable.values[mode]} onCommit={(value) => setVariable(path, { [mode]: value })} />
				</Labeled>
			))}
			<p className="hint">
				Use it as <code>{variable.type === "color" ? `bg-${variable.name}` : `var(--${variable.name})`}</code>. Changes show in every frame.
			</p>
			<Attributes path={path} node={node} skip={new Set(["type", "value", ...collection.modes])} />
		</PanelSection>
	);
}

export function TextStyleDesign({ path, node }: { path: Path; node: ElementNode }) {
	const palette = usePalette();
	const classes = nodeClasses(node);
	return (
		<>
			<PanelSection title="Text style" id="textstyle">
				<Labeled label="Name">
					<TextInput mono label="Text style name" value={stringAttribute(node, "name") ?? ""} onCommit={(value) => setOrRemove(path, "name", value)} />
				</Labeled>
				<p className="hint">
					Use it as <code>type-{stringAttribute(node, "name")}</code>.
				</p>
			</PanelSection>
			<TypographySection classes={classes} paths={[path]} palette={palette} styles={[]} />
			<OtherClasses path={path} classes={classes} />
		</>
	);
}
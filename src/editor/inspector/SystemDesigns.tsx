import { nodeClasses } from "../../core/edit";
import { type ElementNode, type Path, stringAttribute } from "../../core/parse";
import { TOKEN_NAME, VARIABLE_TYPES, type VariableType, variableType } from "../../core/tokens";
import { usePalette } from "../palette";
import { select, toast, useStore } from "../store";
import { TOKEN_NAME_RULE, addMode, addVariable, removeMode, setVariable } from "../system";
import { Icon, PanelSection, Select, Swatch, TextInput } from "../ui";
import { Attributes, OtherClasses, TypographySection } from "./DesignSections";
import { Labeled, Row, setOrRemove } from "./fields";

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

export function CollectionDesign({ path, node }: { path: Path; node: ElementNode }) {
	const system = useStore((s) => s.project.system);
	const collection = system.collections.find((c) => c.path === path);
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

export function VariableDesign({ path, node }: { path: Path; node: ElementNode }) {
	const system = useStore((s) => s.project.system);
	const collection = system.collections.find((c) => path.startsWith(`${c.path}.`));
	const variable = collection?.variables.find((v) => v.path === path);
	if (!collection || !variable) return null;
	return (
		<PanelSection title="Variable" id="variable">
			<Row className="two">
				<Labeled label="Name">
					<TextInput mono label="Variable name" value={variable.name} onCommit={(v) => (TOKEN_NAME.test(v) ? setOrRemove(path, "name", v) : toast(TOKEN_NAME_RULE, "error"))} />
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

export function TextStyleDesign({ path, node }: { path: Path; node: ElementNode }) {
	const palette = usePalette();
	const classes = nodeClasses(node);
	return (
		<>
			<PanelSection title="Text style" id="textstyle">
				<Labeled label="Name">
					<TextInput mono label="Text style name" value={stringAttribute(node, "name") ?? ""} onCommit={(v) => setOrRemove(path, "name", v)} />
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
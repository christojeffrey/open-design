import { type ElementNode, type Path, stringAttribute, elementText, walk } from "../../core/parse";
import { findFrame } from "../../core/project";
import { resolveGoto } from "../../core/render";
import { startPlay } from "../actions";
import { select, useStore } from "../store";
import { Icon, PanelSection, Select } from "../ui";
import { Labeled, setOrRemove } from "./fields";

export function PrototypeTab({ path, node }: { path: Path; node: ElementNode }) {
	const pages = useStore((s) => s.pages);
	const pageName = useStore((s) => s.page);
	const project = useStore((s) => s.project);
	if (node.tag === "Frame") {
		const key = `${pageName}#${stringAttribute(node, "id")}`;
		const incoming: { page: string; path: Path; line: number; label: string }[] = [];
		for (const p of pages) {
			if (!p.designTree) continue;
			walk(p.designTree.children, (layer, layerPath) => {
				const goto = stringAttribute(layer, "goto");
				if (goto && resolveGoto(p.name, goto) === key) incoming.push({ page: p.name, path: layerPath, line: layer.line, label: stringAttribute(layer, "name") ?? elementText(layer) ?? layer.tag });
			});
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
	const value = stringAttribute(node, "goto") ?? "";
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
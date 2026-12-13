import { useAtomValue } from "jotai";
import { type ElementNode, type Path, stringAttribute, elementText, walk } from "../../core/parse";
import { findFrame } from "../../core/project";
import { resolveGoto } from "../../core/render";
import { startPlay } from "../actions";
import { pageNameAtom, pagesAtom, projectAtom, select } from "../project.atoms";
import { Icon, PanelSection, Select } from "../ui";
import { Labeled, setOrRemove } from "./fields";

export function PrototypeTab({ path, node }: { path: Path; node: ElementNode }) {
	const pages = useAtomValue(pagesAtom);
	const pageName = useAtomValue(pageNameAtom);
	const project = useAtomValue(projectAtom);
	if (node.tag === "Frame") {
		const key = `${pageName}#${stringAttribute(node, "id")}`;
		const incoming: { page: string; path: Path; line: number; label: string }[] = [];
		for (const candidatePage of pages) {
			if (!candidatePage.designTree) continue;
			walk(candidatePage.designTree.children, (layer, layerPath) => {
				const goto = stringAttribute(layer, "goto");
				if (goto && resolveGoto(candidatePage.name, goto) === key) incoming.push({ page: candidatePage.name, path: layerPath, line: layer.line, label: stringAttribute(layer, "name") ?? elementText(layer) ?? layer.tag });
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
					{incoming.map((link) => (
						<button key={`${link.page}${link.path}`} type="button" className="list-btn" onClick={() => select(link.path, link.page)}>
							<Icon name="Link" size={12} />
							<span className="ellipsis">{link.label}</span>
							<span className="muted">
								{link.page}:{link.line}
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
	for (const targetPage of pages) for (const candidateFrame of targetPage.frames) choices.push({ value: targetPage.name === pageName ? `#${candidateFrame.id}` : `${targetPage.name}#${candidateFrame.id}`, label: `${targetPage.name === pageName ? "" : `${targetPage.name} › `}${candidateFrame.name}` });
	if (value && !target) choices.push({ value, label: `${value} (missing)` });
	return (
		<PanelSection title="Interaction" id="interaction">
			<Labeled label="On click">
				<Select label="Navigate to" value={value} options={choices} onChange={(value) => setOrRemove(path, "goto", value || null)} />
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
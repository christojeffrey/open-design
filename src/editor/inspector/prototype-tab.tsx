import { useAtomValue } from "jotai";
import { frameKey } from "../../core/frames";
import { stringAttribute, elementText } from "../../core/parse";
import { findFrame, incomingLinks } from "../../core/project";
import { gotoFrameKey } from "../../core/render";
import { pageNameAtom, pagesAtom, projectAtom, select } from "../project.atoms";
import { Icon, LabeledField, PanelSection, Select } from "../ui";
import { startPlay } from "../view-actions";
import { setOrRemoveAttribute } from "./class-edits";
import type { LayerDesignProps } from "./layer-designs.types";
import type { IncomingLinksProps } from "./prototype-tab.types";

export function PrototypeTab({ path, node }: LayerDesignProps) {
	if (node.tag === "Frame") return <IncomingLinks frameNode={node} />;
	return <Interaction path={path} node={node} />;
}

function IncomingLinks({ frameNode }: IncomingLinksProps) {
	const pages = useAtomValue(pagesAtom);
	const pageName = useAtomValue(pageNameAtom);
	const frameId = stringAttribute(frameNode, "id");
	const key = frameId === undefined ? null : frameKey(pageName, frameId);
	const linksToFrame = key === null ? [] : incomingLinks(pages, key);
	const links = linksToFrame.map((link) => {
		const label = stringAttribute(link.node, "name") ?? elementText(link.node) ?? link.node.tag;
		return { pageName: link.pageName, path: link.path, line: link.node.line, label };
	});
	const hasNoLinks = links.length === 0;
	return (
		<>
			<PanelSection title="Flow" id="flow">
				<button type="button" className="btn primary wide" onClick={startPlay}>
					<Icon name="Play" /> Play from this frame
				</button>
			</PanelSection>
			<PanelSection title={`Links to this frame · ${links.length}`} id="incoming">
				{hasNoLinks && <p className="hint">No layer links here. Select a layer and set “On click”.</p>}
				{links.map((link) => (
					<button key={`${link.pageName}${link.path}`} type="button" className="list-btn" onClick={() => select(link.path, link.pageName)}>
						<Icon name="Link" size={12} />
						<span className="ellipsis">{link.label}</span>
						<span className="muted">
							{link.pageName}:{link.line}
						</span>
					</button>
				))}
			</PanelSection>
		</>
	);
}

function Interaction({ path, node }: LayerDesignProps) {
	const pages = useAtomValue(pagesAtom);
	const pageName = useAtomValue(pageNameAtom);
	const project = useAtomValue(projectAtom);
	const goto = stringAttribute(node, "goto") ?? "";
	const gotoKey = gotoFrameKey(pageName, goto);
	const gotoFrame = goto ? findFrame(project, gotoKey) : undefined;
	const isMissing = !!goto && !gotoFrame;
	const frameOptions = pages.flatMap((page) =>
		page.frames.map((frame) => {
			const isSamePage = page.name === pageName;
			const pagePrefix = isSamePage ? "" : `${page.name} › `;
			return { value: isSamePage ? `#${frame.id}` : frameKey(page.name, frame.id), label: `${pagePrefix}${frame.name}` };
		}),
	);
	const missingOptions = isMissing ? [{ value: goto, label: `${goto} (missing)` }] : [];
	const options = [{ value: "", label: "None" }, ...frameOptions, ...missingOptions];
	const setGoto = (value: string) => setOrRemoveAttribute(path, "goto", value || null);
	return (
		<PanelSection title="Interaction" id="interaction">
			<LabeledField label="On click">
				<Select label="Navigate to" value={goto} options={options} onChange={setGoto} />
			</LabeledField>
			{isMissing && <div className="error-box">No frame {goto}.</div>}
			{gotoFrame && (
				<button type="button" className="list-btn" onClick={() => select(gotoFrame.path, gotoFrame.pageName)}>
					<Icon name="ArrowRight" size={12} /> Go to {gotoFrame.name}
				</button>
			)}
		</PanelSection>
	);
}

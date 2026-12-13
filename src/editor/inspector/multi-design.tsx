import { useAtomValue } from "jotai";
import type { ElementNode } from "../../core/parse";
import { type AlignEdge, alignSelection, distributeSelection, groupSelection, isPositioned, pageNode, topSelection, wrapSelectionInFlex } from "../actions";
import { currentPageAtom, selectedPathsAtom } from "../project.atoms";
import { Icon, IconButton, type IconName, PanelSection, plural } from "../ui";
import { DesignSections } from "./design-sections";
import { Row } from "./fields";

export function MultiDesign() {
	const selected = useAtomValue(selectedPathsAtom);
	const page = useAtomValue(currentPageAtom);
	const paths = topSelection();
	const nodes = paths.map((path) => pageNode(path, page)).filter((node): node is ElementNode => !!node);
	const positioned = nodes.every((node) => isPositioned(node));
	const align = (edge: AlignEdge, icon: IconName, title: string) => <IconButton icon={icon} title={title} onClick={() => alignSelection(edge)} />;
	return (
		<>
			<div className="insp-head">
				<div className="insp-title">
					<Icon name="Layers" />
					<span className="insp-name">{plural(selected.length, "layer")}</span>
				</div>
			</div>
			{positioned ? (
				<PanelSection title="Align" id="align">
					<Row>
						{align("left", "AlignStartVertical", "Align left (⌥A)")}
						{align("hcenter", "AlignCenterVertical", "Align horizontal centers (⌥H)")}
						{align("right", "AlignEndVertical", "Align right (⌥D)")}
						{align("top", "AlignStartHorizontal", "Align top (⌥W)")}
						{align("vcenter", "AlignCenterHorizontal", "Align vertical centers (⌥V)")}
						{align("bottom", "AlignEndHorizontal", "Align bottom (⌥S)")}
					</Row>
					<Row>
						<IconButton icon="AlignHorizontalDistributeCenter" title="Distribute horizontal spacing" onClick={() => distributeSelection("x")} />
						<IconButton icon="AlignVerticalDistributeCenter" title="Distribute vertical spacing" onClick={() => distributeSelection("y")} />
					</Row>
				</PanelSection>
			) : (
				<>
					<PanelSection title="Selection" id="multi">
						<Row className="two">
							<button type="button" className="btn" onClick={groupSelection}>
								Group
							</button>
							<button type="button" className="btn" onClick={wrapSelectionInFlex}>
								Wrap in flex
							</button>
						</Row>
					</PanelSection>
					{nodes[0] && <DesignSections paths={paths} node={nodes[0]} />}
				</>
			)}
		</>
	);
}
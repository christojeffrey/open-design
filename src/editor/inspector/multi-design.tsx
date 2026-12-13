import { useAtomValue } from "jotai";
import type { IconName } from "../../core/icons";
import type { ElementNode } from "../../core/parse";
import { groupSelection, isPositioned, nodeAtPath, topSelectedPaths, wrapSelectionInFlex } from "../actions";
import { type AlignEdge, alignSelection, distributeSelection } from "../align-actions";
import { currentPageAtom, selectedPathsAtom } from "../project.atoms";
import { Icon, IconButton, PanelSection, Row, plural } from "../ui";
import { DesignSections } from "./design-sections";

const ALIGN_BUTTONS: { edge: AlignEdge; icon: IconName; title: string }[] = [
	{ edge: "left", icon: "AlignStartVertical", title: "Align left (⌥A)" },
	{ edge: "hcenter", icon: "AlignCenterVertical", title: "Align horizontal centers (⌥H)" },
	{ edge: "right", icon: "AlignEndVertical", title: "Align right (⌥D)" },
	{ edge: "top", icon: "AlignStartHorizontal", title: "Align top (⌥W)" },
	{ edge: "vcenter", icon: "AlignCenterHorizontal", title: "Align vertical centers (⌥V)" },
	{ edge: "bottom", icon: "AlignEndHorizontal", title: "Align bottom (⌥S)" },
];

export function MultiDesign() {
	const selectedPaths = useAtomValue(selectedPathsAtom);
	const page = useAtomValue(currentPageAtom);
	const paths = topSelectedPaths();
	const nodes = paths.map((path) => nodeAtPath(path, page)).filter((node): node is ElementNode => !!node);
	const allPositioned = nodes.every((node) => isPositioned(node));
	const firstNode = nodes[0];
	const heading = plural(selectedPaths.length, "layer");
	return (
		<>
			<div className="insp-head">
				<div className="insp-title">
					<Icon name="Layers" />
					<span className="insp-name">{heading}</span>
				</div>
			</div>
			{allPositioned ? (
				<PanelSection title="Align" id="align">
					<Row>
						{ALIGN_BUTTONS.map((button) => (
							<IconButton key={button.edge} icon={button.icon} title={button.title} onClick={() => alignSelection(button.edge)} />
						))}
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
					{firstNode && <DesignSections paths={paths} node={firstNode} />}
				</>
			)}
		</>
	);
}

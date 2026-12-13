/** The right panel: Design, Prototype and Code tabs for the selection. */
import { useAtomValue } from "jotai";
import { nodeClasses } from "../core/edit";
import { stringAttribute, isComponentTag } from "../core/parse";
import { SYSTEM_PAGE } from "../core/tokens";
import { createComponentFromSelection, isPositioned, pageNode } from "./actions";
import { CodeTab } from "./inspector/code-tab";
import { Attributes, DesignSections, OtherClasses } from "./inspector/design-sections";
import { capitalized } from "./inspector/fields";
import { ComponentDesign, ElementDesign, FrameDesign, Header, IconDesign, InstanceDesign, PropDesign, SectionDesign, VariantDesign } from "./inspector/layer-designs";
import { MultiDesign } from "./inspector/multi-design";
import { PageDesign } from "./inspector/page-design";
import { PrototypeTab } from "./inspector/prototype-tab";
import { CollectionDesign, TextStyleDesign, VariableDesign } from "./inspector/system-designs";
import { prefsAtom, setPrefs } from "./prefs.atoms";
import { pageNameAtom, primarySelectionAtom, projectAtom, selectedPathsAtom, currentPageAtom } from "./project.atoms";
import { Icon, IconButton, type IconName } from "./ui";

export function Inspector() {
	const path = useAtomValue(primarySelectionAtom);
	const node = pageNode(path, useAtomValue(currentPageAtom));
	const count = useAtomValue(selectedPathsAtom).length;
	const tab = useAtomValue(prefsAtom).rightTab;
	const pageName = useAtomValue(pageNameAtom);
	const project = useAtomValue(projectAtom);

	let design: React.ReactNode;
	if (count > 1) design = <MultiDesign />;
	else if (!node || !path) design = <PageDesign />;
	else {
		const title = stringAttribute(node, "name") ?? node.tag;
		const kinds: Record<string, [IconName, string, React.ReactNode]> = {
			Section: ["SquareDashed", "Section", <SectionDesign path={path} node={node} />],
			Frame: ["Frame", "Frame", <><FrameDesign path={path} node={node} /><DesignSections paths={[path]} node={node} frame /></>],
			Component: ["Component", "Component", <ComponentDesign path={path} node={node} />],
			Prop: ["SlidersHorizontal", "Prop", <PropDesign path={path} node={node} />],
			Variant: ["Shapes", "Variant", <VariantDesign path={path} node={node} />],
			Icon: ["Smile", "Icon", <IconDesign path={path} node={node} />],
			Collection: ["Layers", "Collection", <CollectionDesign path={path} node={node} />],
			Variable: ["Variable", "Variable", <VariableDesign path={path} node={node} />],
			TextStyle: ["Type", "Text style", <TextStyleDesign path={path} node={node} />],
		};
		const instance = isComponentTag(node.tag) && !kinds[node.tag];
		const [icon, kind, body] = kinds[node.tag] ?? (instance ? ["Diamond", "Instance", <InstanceDesign path={path} node={node} />] : ["Square", `<${node.tag}>`, <ElementDesign path={path} node={node} />]);
		const iconClassName = node.tag === "Component" || instance ? "comp" : "";
		const showClasses = !["Section", "Component", "Prop", "Variant", "Collection", "Variable", "TextStyle"].includes(node.tag);
		design = (
			<>
				<Header icon={icon} iconClassName={iconClassName} title={node.tag === "Icon" ? (stringAttribute(node, "name") ?? "icon") : title} kind={kind} node={node}>
					{!isPositioned(node) && !["Prop", "Variant", "Collection", "Variable", "TextStyle", "Icon"].includes(node.tag) && !instance && pageName !== SYSTEM_PAGE && (
						<button type="button" className="btn small" onClick={createComponentFromSelection} title="Create component (⌥⌘K)">
							<Icon name="Component" size={12} /> Make component
						</button>
					)}
				</Header>
				{body}
				{showClasses && <OtherClasses path={path} classes={nodeClasses(node)} />}
				{showClasses && <Attributes path={path} node={node} skip={new Set(instance ? (project.components.get(node.tag)?.props.map((propDefinition) => propDefinition.name) ?? []) : [])} />}
			</>
		);
	}

	return (
		<div className="inspector">
			<div className="panel-tabs">
				{(["design", "prototype", "code"] as const).map((tabName) => (
					<button key={tabName} type="button" className={`panel-tab${tab === tabName ? " active" : ""}`} onClick={() => setPrefs({ rightTab: tabName })}>
						{capitalized(tabName)}
					</button>
				))}
				<span className="spacer" />
				<IconButton icon="PanelRightClose" title="Hide the right panel (⌥⌘2)" onClick={() => setPrefs({ showRight: false })} />
			</div>
			<div className="panel-scroll">
				{tab === "design" && design}
				{tab === "prototype" && (node && path && count === 1 ? <PrototypeTab path={path} node={node} /> : <p className="hint pad">Select a frame or a layer to set what a click does.</p>)}
				{tab === "code" && <CodeTab path={count === 1 ? path : null} />}
			</div>
		</div>
	);
}

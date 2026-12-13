import { useAtomValue } from "jotai";
import { nodeClasses } from "../core/edit";
import { stringAttribute, isComponentTag } from "../core/parse";
import { SYSTEM_PAGE } from "../core/tokens";
import { isPositioned, nodeAtPath } from "./actions";
import { createComponentFromSelection } from "./component-actions";
import type { LayerDesign } from "./inspector.types";
import { CodeTab } from "./inspector/code-tab";
import { ComponentDesign, PropDesign, VariantDesign } from "./inspector/component-design";
import { AttributesSection, DesignSections, OtherClassesSection } from "./inspector/design-sections";
import { ElementDesign, FrameDesign, IconDesign, InstanceDesign, LayerHeader, SectionDesign } from "./inspector/layer-designs";
import { MultiDesign } from "./inspector/multi-design";
import { PageDesign } from "./inspector/page-design";
import { PrototypeTab } from "./inspector/prototype-tab";
import { CollectionDesign, TextStyleDesign, VariableDesign } from "./inspector/system-designs";
import { PanelTabs } from "./panel-tabs";
import { RIGHT_TABS, preferencesAtom, setPreferences } from "./prefs.atoms";
import { pageNameAtom, primarySelectionAtom, projectAtom, selectedPathsAtom, currentPageAtom } from "./project.atoms";
import { Icon, IconButton, capitalized } from "./ui";

export function Inspector() {
	const path = useAtomValue(primarySelectionAtom);
	const page = useAtomValue(currentPageAtom);
	const node = nodeAtPath(path, page);
	const selectionCount = useAtomValue(selectedPathsAtom).length;
	const tab = useAtomValue(preferencesAtom).rightTab;
	const tabs = RIGHT_TABS.map((rightTab) => {
		const label = capitalized(rightTab);
		return { tab: rightTab, label };
	});
	const hidePanel = () => setPreferences({ showRight: false });
	const showsDesign = tab === "design";
	const showsPrototype = tab === "prototype";
	const showsCode = tab === "code";
	const prototypeContent = node && path && selectionCount === 1 ? <PrototypeTab path={path} node={node} /> : <p className="hint pad">Select a frame or a layer to set what a click does.</p>;
	const codePath = selectionCount === 1 ? path : null;

	return (
		<div className="inspector">
			<PanelTabs tabs={tabs} activeTab={tab} onSelect={(rightTab) => setPreferences({ rightTab })} endButton={<IconButton icon="PanelRightClose" title="Hide the right panel (⌥⌘2)" onClick={hidePanel} />} />
			<div className="panel-scroll">
				{showsDesign && <DesignTab />}
				{showsPrototype && prototypeContent}
				{showsCode && <CodeTab path={codePath} />}
			</div>
		</div>
	);
}

function DesignTab() {
	const path = useAtomValue(primarySelectionAtom);
	const page = useAtomValue(currentPageAtom);
	const node = nodeAtPath(path, page);
	const selectionCount = useAtomValue(selectedPathsAtom).length;
	const pageName = useAtomValue(pageNameAtom);
	const project = useAtomValue(projectAtom);
	if (selectionCount > 1) return <MultiDesign />;
	if (!node || !path) return <PageDesign />;

	const designsByTag: Record<string, LayerDesign> = {
		Section: { icon: "SquareDashed", kindLabel: "Section", body: <SectionDesign path={path} node={node} /> },
		Frame: { icon: "Frame", kindLabel: "Frame", body: <><FrameDesign path={path} node={node} /><DesignSections paths={[path]} node={node} isFrame /></> },
		Component: { icon: "Component", kindLabel: "Component", body: <ComponentDesign path={path} node={node} /> },
		Prop: { icon: "SlidersHorizontal", kindLabel: "Prop", body: <PropDesign path={path} node={node} /> },
		Variant: { icon: "Shapes", kindLabel: "Variant", body: <VariantDesign path={path} node={node} /> },
		Icon: { icon: "Smile", kindLabel: "Icon", body: <IconDesign path={path} node={node} /> },
		Collection: { icon: "Layers", kindLabel: "Collection", body: <CollectionDesign path={path} node={node} /> },
		Variable: { icon: "Variable", kindLabel: "Variable", body: <VariableDesign path={path} node={node} /> },
		TextStyle: { icon: "Type", kindLabel: "Text style", body: <TextStyleDesign path={path} node={node} /> },
	};
	const isInstance = isComponentTag(node.tag) && !designsByTag[node.tag];
	const elementDesign: LayerDesign = { icon: "Square", kindLabel: `<${node.tag}>`, body: <ElementDesign path={path} node={node} /> };
	const instanceDesign: LayerDesign = { icon: "Diamond", kindLabel: "Instance", body: <InstanceDesign path={path} node={node} /> };
	const { icon, kindLabel, body } = designsByTag[node.tag] ?? (isInstance ? instanceDesign : elementDesign);
	const iconClassName = node.tag === "Component" || isInstance ? "comp" : "";
	const showClasses = !["Section", "Component", "Prop", "Variant", "Collection", "Variable", "TextStyle"].includes(node.tag);
	const canBecomeComponent = !isPositioned(node) && !["Prop", "Variant", "Collection", "Variable", "TextStyle", "Icon"].includes(node.tag) && !isInstance && pageName !== SYSTEM_PAGE;
	const name = stringAttribute(node, "name");
	const title = node.tag === "Icon" ? (name ?? "icon") : (name ?? node.tag);
	const componentDefinition = isInstance ? project.components.get(node.tag) : undefined;
	const propNames = componentDefinition?.props.map((propDefinition) => propDefinition.name) ?? [];
	const skippedAttributes = new Set(propNames);
	const classes = nodeClasses(node);
	return (
		<>
			<LayerHeader icon={icon} iconClassName={iconClassName} title={title} kind={kindLabel} node={node}>
				{canBecomeComponent && (
					<button type="button" className="btn small" onClick={createComponentFromSelection} title="Create component (⌥⌘K)">
						<Icon name="Component" size={12} /> Make component
					</button>
				)}
			</LayerHeader>
			{body}
			{showClasses && <OtherClassesSection path={path} classes={classes} />}
			{showClasses && <AttributesSection path={path} node={node} skip={skippedAttributes} />}
		</>
	);
}

import { useAtomValue } from "jotai";
import { type DragEvent, useMemo, useState } from "react";
import { type IconName, iconKebabName } from "../core/icons";
import { type Project, componentInstanceCounts } from "../core/project";
import { type ComponentDefinition, variantPropNames } from "../core/render";
import { SYSTEM_PAGE } from "../core/tokens";
import type { ComponentAssetRowProps, ElementPreset } from "./asset-list.types";
import { newComponent } from "./component-actions";
import { writeDragPayload } from "./drag-payload";
import { iconNamesMatching } from "./icon-search";
import { TEMPLATES, canInsertIntoSelection, insertComponent, insertMarkup } from "./insert-actions";
import { useColorTokens } from "./palette";
import { projectAtom, select, selectedPathsAtom } from "./project.atoms";
import { SearchField } from "./search-field";
import { openOrCreateSystemPage } from "./system";
import { toastFailure } from "./ui.atoms";
import { Icon, IconButton, IconGrid, PanelSection, Swatch, plural } from "./ui";

const ELEMENT_PRESETS: ElementPreset[] = [
	{ label: "Rectangle", icon: "Square", markup: TEMPLATES.rect() },
	{ label: "Text", icon: "Type", markup: TEMPLATES.text() },
	{ label: "Stack", icon: "Rows3", markup: TEMPLATES.frame() },
	{ label: "Image", icon: "Image", markup: TEMPLATES.image() },
	{ label: "Button", icon: "RectangleHorizontal", markup: `<button class="inline-flex h-8 items-center rounded-md bg-primary px-3 text-sm text-primary-foreground">Button</button>` },
	{ label: "Input", icon: "TextCursorInput", markup: `<input class="h-8 w-[240px] rounded-md border px-2.5 text-sm" placeholder="Value…" />` },
];

export function AssetList() {
	const project = useAtomValue(projectAtom);
	const instanceCounts = useMemo(() => componentInstanceCounts(project), [project]);
	const colorTokens = useColorTokens();
	const selectedPaths = useAtomValue(selectedPathsAtom);
	const [query, setQuery] = useState("");
	const lowerCaseQuery = query.trim().toLowerCase();
	const componentGroups = [...componentsByPage(project, lowerCaseQuery)];
	const iconNames = useMemo(() => {
		const limit = lowerCaseQuery ? 120 : 60;
		return iconNamesMatching(lowerCaseQuery).slice(0, limit);
	}, [lowerCaseQuery]);
	const canInsert = canInsertIntoSelection(selectedPaths);
	const hint = canInsert ? "Click to insert into the selection, or drag onto a frame." : "Drag onto a frame, or select a layer and click.";
	const hasNoComponents = componentGroups.length === 0;
	const noComponentsText = lowerCaseQuery ? `No component matches “${query}”.` : "No components yet.";
	const { textStyles } = project.system;
	const hasNoTextStyles = textStyles.length === 0;
	const openSystemPage = () => openOrCreateSystemPage().catch(toastFailure);
	const insertElement = ({ label, markup }: ElementPreset) => {
		insertMarkup(markup, undefined, { editText: label === "Text" });
	};
	const insertIcon = (kebabName: string) => {
		const markup = TEMPLATES.icon(kebabName);
		insertMarkup(markup);
	};
	const iconTileProps = (iconName: IconName) => {
		const kebabName = iconKebabName(iconName);
		return {
			title: kebabName,
			draggable: true,
			onDragStart: (event: DragEvent) => writeDragPayload(event, { kind: "icon", name: kebabName }),
			disabled: !canInsert,
			onClick: () => insertIcon(kebabName),
		};
	};
	return (
		<div className="assets">
			<SearchField label="Search assets" placeholder="Search components and icons…" query={query} onChange={setQuery} />
			<p className="hint pad-x">{hint}</p>
			<PanelSection title={`Components · ${project.components.size}`} id="assets-components" actions={<IconButton icon="Plus" title="New component" onClick={newComponent} />}>
				{hasNoComponents && <p className="hint">{noComponentsText}</p>}
				{componentGroups.map(([pageName, componentDefinitions]) => (
					<div key={pageName} className="asset-group">
						<div className="asset-group-title">{pageName}</div>
						{componentDefinitions.map((componentDefinition) => {
							const instanceCount = instanceCounts.get(componentDefinition.name) ?? 0;
							return <ComponentAssetRow key={componentDefinition.name} componentDefinition={componentDefinition} instanceCount={instanceCount} canInsert={canInsert} />;
						})}
					</div>
				))}
			</PanelSection>
			<PanelSection title="Elements" id="assets-elements">
				<div className="element-grid">
					{ELEMENT_PRESETS.map((preset) => {
						const title = canInsert ? `Insert ${preset.label.toLowerCase()}` : "Select a layer to insert into";
						return (
							<button key={preset.label} type="button" className="element-btn" disabled={!canInsert} onClick={() => insertElement(preset)} title={title}>
								<Icon name={preset.icon} size={16} />
								{preset.label}
							</button>
						);
					})}
				</div>
			</PanelSection>
			<PanelSection title="Icons · lucide" id="assets-icons">
				<IconGrid iconNames={iconNames} tileProps={iconTileProps} />
			</PanelSection>
			<PanelSection title={`Text styles · ${textStyles.length}`} id="assets-type" actions={<IconButton icon="Settings2" title="Open the system page" onClick={openSystemPage} />}>
				{hasNoTextStyles && <p className="hint">No text styles. Add them on the system page.</p>}
				{textStyles.map((textStyle) => (
					<button key={textStyle.name} type="button" className="list-btn" onClick={() => select(textStyle.path, SYSTEM_PAGE)}>
						<Icon name="Type" size={12} />
						{textStyle.name}
						<span className="muted ellipsis">{textStyle.classes}</span>
					</button>
				))}
			</PanelSection>
			<PanelSection title={`Colors · ${colorTokens.length}`} id="assets-colors">
				<div className="swatch-list">
					{colorTokens.map((colorToken) => (
						<div key={colorToken.name} className="swatch-row" title={colorToken.value}>
							<Swatch color={colorToken.value} />
							<span>{colorToken.name}</span>
						</div>
					))}
				</div>
			</PanelSection>
		</div>
	);
}

function ComponentAssetRow({ componentDefinition, instanceCount, canInsert }: ComponentAssetRowProps) {
	const componentName = componentDefinition.name;
	const propNames = variantPropNames(componentDefinition).join(" · ");
	const insertTitle = canInsert ? `Insert <${componentName}>` : "Select a layer to insert into";
	const instanceLabel = plural(instanceCount, "instance");
	return (
		<div className="asset-row" draggable onDragStart={(event) => writeDragPayload(event, { kind: "component", name: componentName })}>
			<button type="button" className="asset-main" disabled={!canInsert} onClick={() => insertComponent(componentName)} title={insertTitle}>
				<Icon name="Component" size={12} className="comp" />
				<span className="ellipsis">{componentName}</span>
				<span className="muted">{propNames}</span>
			</button>
			<span className="asset-count" title={instanceLabel}>
				{instanceCount}
			</span>
			<IconButton icon="ArrowUpRight" title="Go to main component" onClick={() => select(componentDefinition.path, componentDefinition.pageName)} />
		</div>
	);
}

/** The components that match the query, by the page that holds them. Each page lists them in name order. */
function componentsByPage(project: Project, lowerCaseQuery: string): Map<string, ComponentDefinition[]> {
	const definitionsByPage = new Map<string, ComponentDefinition[]>();
	for (const componentDefinition of project.components.values()) {
		const lowerCaseName = componentDefinition.name.toLowerCase();
		if (lowerCaseQuery && !lowerCaseName.includes(lowerCaseQuery)) continue;
		const earlierDefinitions = definitionsByPage.get(componentDefinition.pageName) ?? [];
		const sortedDefinitions = [...earlierDefinitions, componentDefinition].sort((first, second) => (first.name < second.name ? -1 : 1));
		definitionsByPage.set(componentDefinition.pageName, sortedDefinitions);
	}
	return definitionsByPage;
}

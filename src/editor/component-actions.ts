import { getDefaultStore } from "jotai";
import { insertNode, replaceNode, unindentedNodeMarkup } from "../core/edit";
import { type ElementNode, childPath, elements, isComponentTag, COMPONENT_NAME_PATTERN, DOCUMENT_ROOT } from "../core/parse";
import { COMPONENTS_PAGE, pageFileName } from "../core/project";
import { isPositioned, nodeAtPath } from "./actions";
import { createPage } from "./pages";
import { edit } from "./page-edits";
import { currentPageAtom, primarySelectionAtom, projectAtom, select, findPage } from "./project.atoms";
import { prompt, toast, toastFailure } from "./ui.atoms";

const store = getDefaultStore();

export function createComponentFromSelection(): void {
	const page = store.get(currentPageAtom);
	const selection = store.get(primarySelectionAtom);
	const node = nodeAtPath(selection, page);
	if (!page || !node || !selection || isPositioned(node) || node.tag === "Icon") return toast("Select one layer inside a frame", "error");
	const { components } = store.get(projectAtom);
	const isTaken = (componentName: string) => components.has(componentName);
	promptComponentName("Create component", isTaken, (componentName) => {
		const body = unindentedNodeMarkup(page.text, selection).replace(/\n/g, "\n\t");
		addToComponentsPage(`<Component name="${componentName}">\n\t${body}\n</Component>`, { open: false });
		edit((text) => ({ text: replaceNode(text, selection, `<${componentName} />`), path: selection }));
		const fileName = pageFileName(COMPONENTS_PAGE);
		toast(`Created ${componentName} in ${fileName}`);
	});
}

export function newComponent(): void {
	const isTaken = (componentName: string) => store.get(projectAtom).components.has(componentName);
	promptComponentName("New component", isTaken, (componentName) => {
		addToComponentsPage(`<Component name="${componentName}">\n\t<div class="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm">\n\t\t<Slot />\n\t</div>\n</Component>`, { open: true });
	});
}

export function goToMainComponent(): void {
	const selection = store.get(primarySelectionAtom);
	const node = nodeAtPath(selection);
	const componentDefinition = node && store.get(projectAtom).components.get(node.tag);
	if (componentDefinition) select(componentDefinition.path, componentDefinition.pageName);
}

export function isComponentInstance(node: ElementNode | undefined): boolean {
	if (!node || !isComponentTag(node.tag)) return false;
	return store.get(projectAtom).components.has(node.tag);
}

function promptComponentName(title: string, isTaken: (componentName: string) => boolean, createComponent: (componentName: string) => void): void {
	prompt({
		title,
		label: "Name",
		value: "",
		placeholder: "StatusCard",
		submit: "Create",
		onSubmit: (componentName) => {
			if (!COMPONENT_NAME_PATTERN.test(componentName)) return "Use PascalCase, like StatusCard";
			if (isTaken(componentName)) return `A component ${componentName} exists`;
			createComponent(componentName);
			return null;
		},
	});
}

function addToComponentsPage(markup: string, { open }: { open: boolean }): void {
	const componentsPage = findPage(COMPONENTS_PAGE);
	if (!componentsPage?.designTree) {
		createPage(COMPONENTS_PAGE, `${markup}\n`, { open }).catch(toastFailure);
		return;
	}
	const index = elements(componentsPage.designTree.children).length;
	edit((text) => insertNode(text, DOCUMENT_ROOT, index, markup), COMPONENTS_PAGE);
	if (!open) return;
	const componentPath = childPath(DOCUMENT_ROOT, index);
	select(componentPath, COMPONENTS_PAGE);
}

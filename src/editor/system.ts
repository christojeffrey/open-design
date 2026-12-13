import { getDefaultStore } from "jotai";
import { insertNode, setAttributes } from "../core/edit";
import { type Path, elements, childPath, DOCUMENT_ROOT } from "../core/parse";
import { pageFileName } from "../core/project";
import { SYSTEM_PAGE, TOKEN_NAME, type VariableType, addCollectionMode, collectionModes, nextVariableName, removeCollectionMode } from "../core/tokens";
import { nodeAtPath } from "./actions";
import { createPage } from "./pages";
import { edit } from "./page-edits";
import { projectAtom, select, showPage, findPage } from "./project.atoms";
import { confirm, prompt, toast, toastResponse } from "./ui.atoms";

export const TOKEN_NAME_RULE = "Use lowercase letters, digits and -";

const store = getDefaultStore();

export async function importSystem(): Promise<void> {
	const response = await fetch("/api/system/import", { method: "POST" });
	if (!response.ok) return toastResponse(response);
	const text = await response.text();
	const existingPage = findPage(SYSTEM_PAGE);
	if (!existingPage) {
		await createPage(SYSTEM_PAGE, text);
		toast("Imported the variables of the project CSS");
		return;
	}
	const fileName = pageFileName(SYSTEM_PAGE);
	confirm({
		title: "Replace the system page?",
		message: `This replaces every collection and text style in ${fileName} with the variables of the project CSS. ⌘Z undoes it.`,
		submit: "Replace",
		danger: true,
		onSubmit: () => {
			edit(() => ({ text, path: null }), SYSTEM_PAGE);
			showPage(SYSTEM_PAGE);
		},
	});
}

export async function openOrCreateSystemPage(): Promise<void> {
	if (!findPage(SYSTEM_PAGE)) await createPage(SYSTEM_PAGE, '<Collection name="Color" modes="light dark">\n</Collection>\n');
	showPage(SYSTEM_PAGE);
}

export function addCollection(): void {
	const page = findPage(SYSTEM_PAGE);
	if (!page?.designTree) return;
	prompt({
		title: "New collection",
		label: "Name",
		value: "",
		placeholder: "Spacing",
		submit: "Create",
		onSubmit: (name) => {
			if (!name) return "Give the collection a name";
			const index = store.get(projectAtom).system.collections.length;
			edit((text) => insertNode(text, DOCUMENT_ROOT, index, `<Collection name="${name}">\n</Collection>`), SYSTEM_PAGE);
			const collectionPath = childPath(DOCUMENT_ROOT, index);
			select(collectionPath, SYSTEM_PAGE);
			return null;
		},
	});
}

export function addVariable(collectionPath: Path, type: VariableType): void {
	const page = findPage(SYSTEM_PAGE);
	const node = nodeAtPath(collectionPath, page);
	if (!node) return;
	const { system } = store.get(projectAtom);
	const variableName = nextVariableName(system, type);
	const modes = collectionModes(node);
	const sample = { color: "#888888", length: "8px", number: "1", font: "Inter, sans-serif", string: "" }[type];
	const modeAttributes = modes.map((mode) => `${mode}="${sample}"`).join(" ");
	const index = elements(node.children).length;
	edit((text) => insertNode(text, collectionPath, index, `<Variable name="${variableName}" type="${type}" ${modeAttributes} />`), SYSTEM_PAGE);
	const variablePath = childPath(collectionPath, index);
	select(variablePath, SYSTEM_PAGE);
}

export function addMode(collectionPath: Path): void {
	const page = findPage(SYSTEM_PAGE);
	const node = nodeAtPath(collectionPath, page);
	if (!node) return;
	const modes = collectionModes(node);
	prompt({
		title: "New mode",
		label: "Name",
		value: "",
		placeholder: "dark",
		submit: "Add mode",
		onSubmit: (mode) => {
			if (!TOKEN_NAME.test(mode)) return TOKEN_NAME_RULE;
			if (modes.includes(mode)) return `The mode ${mode} exists`;
			edit((text) => addCollectionMode(text, collectionPath, node, mode), SYSTEM_PAGE);
			return null;
		},
	});
}

export function removeMode(collectionPath: Path, mode: string): void {
	const page = findPage(SYSTEM_PAGE);
	const node = nodeAtPath(collectionPath, page);
	if (!node) return;
	const keptModes = collectionModes(node).filter((keptMode) => keptMode !== mode);
	if (keptModes.length === 0) return toast("A collection keeps one mode", "error");
	edit((text) => removeCollectionMode(text, collectionPath, mode), SYSTEM_PAGE);
}

export function setVariable(path: Path, values: Record<string, string | null>): void {
	edit((text) => setAttributes(text, path, values), SYSTEM_PAGE);
}

export function addTextStyle(): void {
	const designTree = findPage(SYSTEM_PAGE)?.designTree;
	if (!designTree) return;
	prompt({
		title: "New text style",
		label: "Name",
		value: "",
		placeholder: "page-title",
		submit: "Create",
		onSubmit: (name) => {
			if (!TOKEN_NAME.test(name)) return TOKEN_NAME_RULE;
			const { textStyles } = store.get(projectAtom).system;
			if (textStyles.some((textStyle) => textStyle.name === name)) return `The text style ${name} exists`;
			const index = elements(designTree.children).length;
			edit((text) => insertNode(text, DOCUMENT_ROOT, index, `<TextStyle name="${name}" class="text-sm" />`), SYSTEM_PAGE);
			const textStylePath = childPath(DOCUMENT_ROOT, index);
			select(textStylePath, SYSTEM_PAGE);
			return null;
		},
	});
}

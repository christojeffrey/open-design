/** Commands of the system page: collections, modes, variables and text styles. */
import { insertNode, removeAttr, setAttr, setAttrs } from "../core/edit";
import { type Path, attrString, elements } from "../core/parse";
import { SYSTEM_PAGE, TOKEN_NAME, type VariableType, collectionModes } from "../core/tokens";
import { nodeOf } from "./actions";
import { createPage } from "./pages";
import { confirm, edit, getState, prompt, select, toast } from "./store";

export const TOKEN_NAME_RULE = "Use lowercase letters, digits and -";

function systemPage() {
	return getState().pages.find((p) => p.name === SYSTEM_PAGE);
}

export async function importSystem(): Promise<void> {
	const response = await fetch("/api/system/import", { method: "POST" });
	if (!response.ok) return toast(await response.text(), "error");
	const text = await response.text();
	const existing = systemPage();
	if (!existing) {
		await createPage(SYSTEM_PAGE, text);
		toast("Imported the variables of the project CSS");
		return;
	}
	confirm({
		title: "Replace the system page?",
		message: "This replaces every collection and text style in system.design.jsx with the variables of the project CSS. ⌘Z undoes it.",
		submit: "Replace",
		danger: true,
		onSubmit: () => {
			edit(() => ({ source: text, path: null }), SYSTEM_PAGE);
			select(null, SYSTEM_PAGE);
		},
	});
}

/** Opens the system page; makes an empty one first when the folder has none. */
export async function openSystem(): Promise<void> {
	if (!systemPage()) await createPage(SYSTEM_PAGE, '<Collection name="Color" modes="light dark">\n</Collection>\n');
	select(null, SYSTEM_PAGE);
}

export function addCollection(): void {
	const page = systemPage();
	if (!page?.doc) return;
	prompt({
		title: "New collection",
		label: "Name",
		value: "",
		placeholder: "Spacing",
		submit: "Create",
		onSubmit: (name) => {
			if (!name) return "Give the collection a name";
			const index = getState().project.system.collections.length;
			edit((source) => insertNode(source, null, index, `<Collection name="${name}">\n</Collection>`), SYSTEM_PAGE);
			select(String(index), SYSTEM_PAGE);
			return null;
		},
	});
}

export function addVariable(collection: Path, type: VariableType): void {
	const page = systemPage();
	const node = nodeOf(collection, page);
	if (!node) return;
	const taken = new Set(getState().project.system.collections.flatMap((systemCollection) => systemCollection.variables.map((variable) => variable.name)));
	let n = 1;
	while (taken.has(`${type}-${n}`)) n++;
	const modes = collectionModes(node);
	const sample = { color: "#888888", length: "8px", number: "1", font: "Inter, sans-serif", string: "" }[type];
	const values = modes.map((mode) => `${mode}="${sample}"`).join(" ");
	const index = elements(node.children).length;
	edit((source) => insertNode(source, collection, index, `<Variable name="${type}-${n}" type="${type}" ${values} />`), SYSTEM_PAGE);
	select(`${collection}.${index}`, SYSTEM_PAGE);
}

export function addMode(collection: Path): void {
	const node = nodeOf(collection, systemPage());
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
			edit((source) => {
				let next = setAttr(source, collection, "modes", [...modes, mode].join(" "));
				elements(node.children).forEach((child, i) => {
					const copy = attrString(child, modes[0]) ?? attrString(child, "value");
					if (copy !== undefined) next = setAttr(next, `${collection}.${i}`, mode, copy);
				});
				return next;
			}, SYSTEM_PAGE);
			return null;
		},
	});
}

export function removeMode(collection: Path, mode: string): void {
	const node = nodeOf(collection, systemPage());
	if (!node) return;
	const modes = collectionModes(node).filter((kept) => kept !== mode);
	if (modes.length === 0) return toast("A collection keeps one mode", "error");
	edit((source) => {
		let next = setAttr(source, collection, "modes", modes.join(" "));
		elements(node.children).forEach((_, i) => {
			next = removeAttr(next, `${collection}.${i}`, mode);
		});
		return next;
	}, SYSTEM_PAGE);
}

export function setVariable(path: Path, values: Record<string, string | null>): void {
	edit((source) => setAttrs(source, path, values), SYSTEM_PAGE);
}

export function addTextStyle(): void {
	const doc = systemPage()?.doc;
	if (!doc) return;
	prompt({
		title: "New text style",
		label: "Name",
		value: "",
		placeholder: "page-title",
		submit: "Create",
		onSubmit: (name) => {
			if (!TOKEN_NAME.test(name)) return TOKEN_NAME_RULE;
			if (getState().project.system.textStyles.some((textStyle) => textStyle.name === name)) return `The text style ${name} exists`;
			const index = elements(doc.children).length;
			edit((source) => insertNode(source, null, index, `<TextStyle name="${name}" class="text-sm" />`), SYSTEM_PAGE);
			select(String(index), SYSTEM_PAGE);
			return null;
		},
	});
}

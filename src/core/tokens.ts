/**
 * The system page (`system.design.jsx`): variables, colors and text styles.
 *
 *   <Collection name="Color" modes="light dark">
 *     <Variable name="primary" type="color" light="oklch(0.79 0.18 88)" dark="oklch(0.79 0.18 88)" />
 *   </Collection>
 *   <Collection name="Shape">
 *     <Variable name="radius" type="length" value="0.5rem" />
 *   </Collection>
 *   <TextStyle name="page-title" class="text-xl font-semibold tracking-tight" />
 *
 * It compiles to CSS: the first mode on :root, each other mode on `.<mode>`, color variables
 * as Tailwind colors (`bg-primary`), and each text style as the utility `type-<name>`.
 */
import { applyToEach, parseElement, removeAttribute, setAttribute } from "./edit";
import { DOCUMENT_ROOT, type DesignTree, type ElementNode, type Path, stringAttribute, childPath, childPaths, elements } from "./parse";
import { firstFreeSuffix } from "./utils";

export const SYSTEM_PAGE = "system";
export const VARIABLE_TYPES = ["color", "length", "number", "font", "string"] as const;
export const ACCENT_COLOR = "#0d99ff";
/** The name of a variable, a mode or a text style: it becomes a CSS name. */
export const TOKEN_NAME = /^[a-z][a-z0-9-]*$/;

export type VariableType = (typeof VARIABLE_TYPES)[number];

export type Variable = { name: string; type: VariableType; values: Record<string, string>; path: Path };
export type Collection = { name: string; modes: string[]; variables: Variable[]; path: Path };
export type TextStyle = { name: string; classes: string; path: Path };
export type System = { collections: Collection[]; textStyles: TextStyle[] };

export type ColorToken = { name: string; value: string };

export function variableType(value: string | undefined): VariableType | undefined {
	return VARIABLE_TYPES.find((type) => type === value);
}

export function collectionModes(node: ElementNode): string[] {
	return (stringAttribute(node, "modes") ?? "value").split(/\s+/).filter(Boolean);
}

export function readSystem(designTree: DesignTree | null): System {
	const system: System = { collections: [], textStyles: [] };
	if (!designTree) return system;
	elements(designTree.children).forEach((node, index) => {
		const path = childPath(DOCUMENT_ROOT, index);
		if (node.tag === "Collection") {
			const collection = readCollection(node, path);
			system.collections.push(collection);
		} else if (node.tag === "TextStyle") {
			const textStyle: TextStyle = { name: stringAttribute(node, "name") ?? "", classes: stringAttribute(node, "class") ?? "", path };
			system.textStyles.push(textStyle);
		}
	});
	return system;
}

function colorVariables(system: System): Variable[] {
	return system.collections.flatMap((collection) => collection.variables.filter((variable) => variable.type === "color"));
}

/** The color variables of the system page, with the value of their first mode. */
export function systemColorTokens(system: System): ColorToken[] {
	return colorVariables(system).map((variable) => ({ name: variable.name, value: Object.values(variable.values)[0] ?? "" }));
}

export function selectableFrameModes(system: System): string[] {
	const modes = system.collections.filter((collection) => collection.modes.length > 1).flatMap((collection) => collection.modes);
	const uniqueModes = new Set(modes);
	return [...uniqueModes];
}

/** The first free name such as `color-1` across all collections. */
export function nextVariableName(system: System, type: VariableType): string {
	const names = system.collections.flatMap((collection) => collection.variables.map((variable) => variable.name));
	const takenNames = new Set(names);
	const suffix = firstFreeSuffix(1, (candidate) => takenNames.has(`${type}-${candidate}`));
	return `${type}-${suffix}`;
}

/** The new mode starts with the values that the first mode has in `collectionNode`, which can be older than `text`. */
export function addCollectionMode(text: string, collectionPath: Path, collectionNode: ElementNode, mode: string): string {
	const modes = collectionModes(collectionNode);
	const modesText = [...modes, mode].join(" ");
	const withMode = setAttribute(text, collectionPath, "modes", modesText);
	const variables = elements(collectionNode.children).map((child, index) => ({ child, path: childPath(collectionPath, index) }));
	return applyToEach(withMode, variables, (edited, { child, path }) => {
		const firstModeValue = stringAttribute(child, modes[0]) ?? stringAttribute(child, "value");
		return firstModeValue === undefined ? edited : setAttribute(edited, path, mode, firstModeValue);
	});
}

export function removeCollectionMode(text: string, collectionPath: Path, mode: string): string {
	const node = parseElement(text, collectionPath);
	const modesText = collectionModes(node)
		.filter((kept) => kept !== mode)
		.join(" ");
	const withoutMode = setAttribute(text, collectionPath, "modes", modesText);
	const variableCount = elements(node.children).length;
	const variablePaths = childPaths(collectionPath, 0, variableCount);
	return applyToEach(withoutMode, variablePaths, (edited, path) => removeAttribute(edited, path, mode));
}

export function systemCss(system: System): string {
	const cssLinesByMode = new Map<string, string[]>();
	const themeLines: string[] = [];
	for (const collection of system.collections) {
		collection.modes.forEach((mode, index) => {
			const selector = index === 0 ? ":root" : `.${mode}, [data-mode="${mode}"]`;
			const lines = cssLinesByMode.get(selector) ?? [];
			for (const variable of collection.variables) {
				if (!TOKEN_NAME.test(variable.name) || !variable.values[mode]) continue;
				lines.push(`\t--${variable.name}: ${variable.values[mode]};`);
			}
			cssLinesByMode.set(selector, lines);
		});
		for (const collectionVariable of collection.variables) {
			if (!TOKEN_NAME.test(collectionVariable.name)) continue;
			if (collectionVariable.type === "color") themeLines.push(`\t--color-${collectionVariable.name}: var(--${collectionVariable.name});`);
			if (collectionVariable.type === "font") themeLines.push(`\t--font-${collectionVariable.name}: var(--${collectionVariable.name});`);
		}
	}
	let css = "";
	for (const [selector, lines] of cssLinesByMode) if (lines.length) css += `${selector} {\n${lines.join("\n")}\n}\n`;
	if (themeLines.length) css += `@theme inline {\n${themeLines.join("\n")}\n}\n`;
	for (const textStyle of system.textStyles) {
		if (!TOKEN_NAME.test(textStyle.name) || !textStyle.classes.trim()) continue;
		css += `@utility type-${textStyle.name} {\n\t@apply ${textStyle.classes};\n}\n`;
	}
	return css;
}

function readCollection(node: ElementNode, path: Path): Collection {
	const modes = collectionModes(node);
	const variables: Variable[] = [];
	elements(node.children).forEach((child, index) => {
		if (child.tag !== "Variable") return;
		const values: Record<string, string> = {};
		const fallback = stringAttribute(child, "value");
		for (const mode of modes) values[mode] = stringAttribute(child, mode) ?? fallback ?? "";
		const typeText = stringAttribute(child, "type");
		const type = variableType(typeText) ?? "color";
		const variablePath = childPath(path, index);
		const name = stringAttribute(child, "name") ?? "";
		variables.push({ name, type, values, path: variablePath });
	});
	return { name: stringAttribute(node, "name") ?? "Collection", modes, variables, path };
}

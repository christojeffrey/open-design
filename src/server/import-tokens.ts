import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { ColorToken, VariableType } from "../core/tokens";

export function importSystemFromCss(cssPath: string): string {
	const css = readCssWithImports(cssPath);
	const rootBody = selectorBodies(css, /:root/);
	const darkBody = selectorBodies(css, /\.dark/);
	const light = cssVariables(rootBody);
	const dark = cssVariables(darkBody);
	const lightDarkVariableLines: string[] = [];
	const otherVariableLines: string[] = [];
	for (const [name, value] of light) {
		const type = guessType(name, value);
		const darkValue = dark.get(name);
		if (type === "color") {
			lightDarkVariableLines.push(`\t<Variable name="${name}" type="color" light="${value}" dark="${darkValue ?? value}" />`);
		} else if (darkValue && darkValue !== value) {
			lightDarkVariableLines.push(`\t<Variable name="${name}" type="${type}" light="${value}" dark="${darkValue}" />`);
		} else {
			const singleQuotedValue = value.replace(/"/g, "'");
			otherVariableLines.push(`\t<Variable name="${name}" type="${type}" value="${singleQuotedValue}" />`);
		}
	}
	const parts = [`{/* Imported from ${cssPath}. These values override the project CSS in every frame. */}`];
	const lightDarkLines = lightDarkVariableLines.join("\n");
	parts.push(`<Collection name="Color" modes="light dark">\n${lightDarkLines}\n</Collection>`);
	if (otherVariableLines.length) {
		const otherLines = otherVariableLines.join("\n");
		parts.push(`<Collection name="Other">\n${otherLines}\n</Collection>`);
	}
	return `${parts.join("\n\n")}\n`;
}

/**
 * The color tokens a frame can use. Light values only.
 * A system page variable wins over a project CSS token.
 */
export function colorTokens(cssPath: string | null, systemColors: ColorToken[]): ColorToken[] {
	const tokens = new Map<string, string>();
	if (cssPath) {
		const css = readCssWithImports(cssPath);
		const rootBody = selectorBodies(css, /:root/);
		const themeBody = selectorBodies(css, /@theme(\s+inline)?/);
		const root = cssVariables(rootBody);
		const theme = cssVariables(themeBody);
		const followCssVariable = (value: string, depth = 0): string => {
			const reference = /^var\(--([\w-]+)\)$/.exec(value);
			if (!reference || depth > 8) return value;
			const referenced = root.get(reference[1]) ?? theme.get(reference[1]) ?? value;
			return followCssVariable(referenced, depth + 1);
		};
		for (const [name, value] of theme) {
			if (!name.startsWith("color-") || /-\d{2,3}$/.test(name)) continue;
			const tokenName = name.slice("color-".length);
			const tokenValue = followCssVariable(value);
			tokens.set(tokenName, tokenValue);
		}
	}
	for (const variable of systemColors) tokens.set(variable.name, variable.value);
	return [...tokens].map(([name, value]) => ({ name, value })).sort((first, second) => first.name.localeCompare(second.name));
}

function readCssWithImports(path: string, seenPaths = new Set<string>()): string {
	if (seenPaths.has(path) || !existsSync(path)) return "";
	seenPaths.add(path);
	const css = readFileSync(path, "utf8");
	return css.replace(/@import\s+["']([^"']+)["'][^;]*;/g, (_importStatement, importPath: string) => {
		if (!importPath.startsWith(".")) return "";
		const folder = dirname(path);
		const resolvedPath = resolve(folder, importPath);
		return readCssWithImports(resolvedPath, seenPaths);
	});
}

function cssVariables(block: string): Map<string, string> {
	const variables = new Map<string, string>();
	const withoutComments = block.replace(/\/\*[\s\S]*?\*\//g, "");
	for (const match of withoutComments.matchAll(/--([a-z][\w-]*)\s*:\s*([^;]+);/g)) {
		const value = match[2].replace(/\s+/g, " ").trim();
		variables.set(match[1], value);
	}
	return variables;
}

function selectorBodies(css: string, selector: RegExp): string {
	let bodies = "";
	const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
	const blockOpening = new RegExp(`(^|[}\\s])${selector.source}\\s*\\{`, "g");
	for (const match of withoutComments.matchAll(blockOpening)) {
		let depth = 1;
		let position = match.index + match[0].length;
		const start = position;
		while (position < withoutComments.length && depth > 0) {
			if (withoutComments[position] === "{") depth++;
			if (withoutComments[position] === "}") depth--;
			position++;
		}
		bodies += withoutComments.slice(start, position - 1);
	}
	return bodies;
}

function guessType(name: string, value: string): VariableType {
	if (/^(oklch|oklab|rgb|hsl|#|color-mix|lab|lch)/i.test(value)) return "color";
	if (/^-?[\d.]+(rem|px|em|%)$/.test(value)) return "length";
	if (name.startsWith("font") || /,/.test(value)) return "font";
	if (/^-?[\d.]+$/.test(value)) return "number";
	return "string";
}

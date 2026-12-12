/** Builds a system page from the variables of the project CSS. Server only: it reads files. */
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { VariableType } from "../core/tokens";

function readCssWithImports(path: string, seen = new Set<string>()): string {
	if (seen.has(path) || !existsSync(path)) return "";
	seen.add(path);
	const css = readFileSync(path, "utf8");
	return css.replace(/@import\s+["']([^"']+)["'][^;]*;/g, (all, target: string) => {
		if (!target.startsWith(".")) return "";
		return readCssWithImports(resolve(dirname(path), target), seen);
	});
}

function declarations(block: string): Map<string, string> {
	const vars = new Map<string, string>();
	const clean = block.replace(/\/\*[\s\S]*?\*\//g, "");
	for (const match of clean.matchAll(/--([a-z][\w-]*)\s*:\s*([^;]+);/g)) vars.set(match[1], match[2].replace(/\s+/g, " ").trim());
	return vars;
}

function blocks(css: string, selector: RegExp): string {
	let out = "";
	const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
	for (const match of clean.matchAll(new RegExp(`(^|[}\\s])${selector.source}\\s*\\{`, "g"))) {
		let depth = 1;
		let position = (match.index ?? 0) + match[0].length;
		const start = position;
		while (position < clean.length && depth > 0) {
			if (clean[position] === "{") depth++;
			if (clean[position] === "}") depth--;
			position++;
		}
		out += clean.slice(start, position - 1);
	}
	return out;
}

function guessType(name: string, value: string): VariableType {
	if (/^(oklch|oklab|rgb|hsl|#|color-mix|lab|lch)/i.test(value)) return "color";
	if (/^-?[\d.]+(rem|px|em|%)$/.test(value)) return "length";
	if (name.startsWith("font") || /,/.test(value)) return "font";
	if (/^-?[\d.]+$/.test(value)) return "number";
	return "string";
}

/** A system page made from the `:root` and `.dark` variables of a CSS file and its local imports. */
export function importSystemFromCss(cssPath: string): string {
	const css = readCssWithImports(cssPath);
	const light = declarations(blocks(css, /:root/));
	const dark = declarations(blocks(css, /\.dark/));
	const colors: string[] = [];
	const other: string[] = [];
	for (const [name, value] of light) {
		const type = guessType(name, value);
		const darkValue = dark.get(name);
		if (type === "color") {
			colors.push(`\t<Variable name="${name}" type="color" light="${value}" dark="${darkValue ?? value}" />`);
		} else if (darkValue && darkValue !== value) {
			colors.push(`\t<Variable name="${name}" type="${type}" light="${value}" dark="${darkValue}" />`);
		} else {
			other.push(`\t<Variable name="${name}" type="${type}" value="${value.replace(/"/g, "'")}" />`);
		}
	}
	const parts = [`{/* Imported from ${cssPath}. These values override the project CSS in every frame. */}`];
	parts.push(`<Collection name="Color" modes="light dark">\n${colors.join("\n")}\n</Collection>`);
	if (other.length) parts.push(`<Collection name="Other">\n${other.join("\n")}\n</Collection>`);
	return `${parts.join("\n\n")}\n`;
}

/**
 * The color tokens a frame can use, with their light values: `--color-*` of the project CSS `@theme` blocks
 * (and their `:root` values), then the color variables of the system page, which win.
 */
export function colorTokens(cssPath: string | null, system: { name: string; value: string }[]): { name: string; value: string }[] {
	const tokens = new Map<string, string>();
	if (cssPath) {
		const css = readCssWithImports(cssPath);
		const root = declarations(blocks(css, /:root/));
		const theme = declarations(blocks(css, /@theme(\s+inline)?/));
		const resolveVar = (value: string, depth = 0): string => {
			const reference = /^var\(--([\w-]+)\)$/.exec(value);
			if (!reference || depth > 8) return value;
			return resolveVar(root.get(reference[1]) ?? theme.get(reference[1]) ?? value, depth + 1);
		};
		for (const [name, value] of theme) {
			if (name.startsWith("color-") && !/-\d{2,3}$/.test(name)) tokens.set(name.slice("color-".length), resolveVar(value));
		}
	}
	for (const variable of system) tokens.set(variable.name, variable.value);
	return [...tokens].map(([name, value]) => ({ name, value })).sort((first, second) => first.name.localeCompare(second.name));
}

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
import { type DesignTree, type ElementNode, type Path, stringAttribute, childPath, elements } from "./parse";
import { escapeHtml } from "./render";

export const SYSTEM_PAGE = "system";
export const VARIABLE_TYPES = ["color", "length", "number", "font", "string"] as const;

export type VariableType = (typeof VARIABLE_TYPES)[number];

export function variableType(value: string | undefined): VariableType | undefined {
	return VARIABLE_TYPES.find((type) => type === value);
}

export type Variable = { name: string; type: VariableType; values: Record<string, string>; path: Path; line: number };
export type Collection = { name: string; modes: string[]; variables: Variable[]; path: Path; line: number };
export type TextStyle = { name: string; classes: string; path: Path; line: number };
export type System = { collections: Collection[]; textStyles: TextStyle[]; textStylesPath: Path | null };

/** The name of a variable, a mode or a text style: it becomes a CSS name. */
export const TOKEN_NAME = /^[a-z][a-z0-9-]*$/;

/** The modes of a `<Collection>`; a collection with no `modes` has the one mode `value`. */
export function collectionModes(node: ElementNode): string[] {
	return (stringAttribute(node, "modes") ?? "value").split(/\s+/).filter(Boolean);
}

export function readSystem(designTree: DesignTree | null): System {
	const system: System = { collections: [], textStyles: [], textStylesPath: null };
	if (!designTree) return system;
	elements(designTree.children).forEach((node, index) => {
		const path = String(index);
		if (node.tag === "Collection") {
			const modes = collectionModes(node);
			const variables: Variable[] = [];
			elements(node.children).forEach((child, i) => {
				if (child.tag !== "Variable") return;
				const values: Record<string, string> = {};
				const fallback = stringAttribute(child, "value");
				for (const mode of modes) values[mode] = stringAttribute(child, mode) ?? fallback ?? "";
				const type = variableType(stringAttribute(child, "type")) ?? "color";
				variables.push({ name: stringAttribute(child, "name") ?? "", type, values, path: childPath(path, i), line: child.line });
			});
			system.collections.push({ name: stringAttribute(node, "name") ?? "Collection", modes, variables, path, line: node.line });
		} else if (node.tag === "TextStyle") {
			system.textStylesPath ??= path;
			system.textStyles.push({ name: stringAttribute(node, "name") ?? "", classes: stringAttribute(node, "class") ?? "", path, line: node.line });
		}
	});
	return system;
}

export function colorVariables(system: System): Variable[] {
	return system.collections.flatMap((c) => c.variables.filter((v) => v.type === "color"));
}

/** The modes a frame can pick: those of the collections with more than one mode. */
export function frameModes(system: System): string[] {
	return [...new Set(system.collections.filter((c) => c.modes.length > 1).flatMap((c) => c.modes))];
}

/** CSS for the system page, to append after the project CSS. */
export function systemCss(system: System): string {
	const byMode = new Map<string, string[]>();
	const theme: string[] = [];
	for (const collection of system.collections) {
		collection.modes.forEach((mode, i) => {
			const selector = i === 0 ? ":root" : `.${mode}, [data-mode="${mode}"]`;
			const lines = byMode.get(selector) ?? [];
			for (const v of collection.variables) {
				if (!TOKEN_NAME.test(v.name) || !v.values[mode]) continue;
				lines.push(`\t--${v.name}: ${v.values[mode]};`);
			}
			byMode.set(selector, lines);
		});
		for (const v of collection.variables) {
			if (!TOKEN_NAME.test(v.name)) continue;
			if (v.type === "color") theme.push(`\t--color-${v.name}: var(--${v.name});`);
			if (v.type === "font") theme.push(`\t--font-${v.name}: var(--${v.name});`);
		}
	}
	let css = "";
	for (const [selector, lines] of byMode) if (lines.length) css += `${selector} {\n${lines.join("\n")}\n}\n`;
	if (theme.length) css += `@theme inline {\n${theme.join("\n")}\n}\n`;
	for (const style of system.textStyles) {
		if (!TOKEN_NAME.test(style.name) || !style.classes.trim()) continue;
		css += `@utility type-${style.name} {\n\t@apply ${style.classes};\n}\n`;
	}
	return css;
}

// ── Boards: how the system page shows on the canvas ─────────────

const BOARD = "font-family:Inter,ui-sans-serif,system-ui,sans-serif;font-size:12px;color:#1e1e1e;background:#fff;padding:24px;display:inline-flex;flex-direction:column;gap:12px;min-width:480px";
const HEAD = "font-size:11px;color:#8a8a8a;text-transform:uppercase;letter-spacing:.04em";

export function renderCollectionBoard(collection: Collection): string {
	const cols = collection.modes.length;
	const head = `<div style="display:grid;grid-template-columns:220px repeat(${cols},180px);gap:12px;${HEAD}"><span>Name</span>${collection.modes.map((m) => `<span>${escapeHtml(m)}</span>`).join("")}</div>`;
	const rows = collection.variables
		.map((v) => {
			const cells = collection.modes
				.map((m) => {
					const value = v.values[m] ?? "";
					let preview = "";
					if (v.type === "color") preview = `<span style="width:28px;height:28px;border-radius:6px;flex:none;box-shadow:inset 0 0 0 1px rgb(0 0 0/.1);background:${escapeHtml(value)}"></span>`;
					if (v.type === "length") preview = `<span style="height:12px;flex:none;border-radius:2px;background:#0d99ff;width:min(120px, ${escapeHtml(value)})"></span>`;
					if (v.type === "font") preview = `<span style="font-family:${escapeHtml(value)};font-size:18px;flex:none">Ag</span>`;
					return `<span style="display:flex;align-items:center;gap:8px;min-width:0">${preview}<span style="font-family:ui-monospace,monospace;font-size:10.5px;color:#666;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(value)}</span></span>`;
				})
				.join("");
			return `<div data-node="${v.path}" style="display:grid;grid-template-columns:220px repeat(${cols},180px);gap:12px;align-items:center;padding:6px 8px;margin:0 -8px;border-radius:6px"><span style="font-weight:500">${escapeHtml(v.name)}<span style="color:#aaa;font-weight:400;margin-left:6px">${escapeHtml(v.type)}</span></span>${cells}</div>`;
		})
		.join("");
	const empty = collection.variables.length ? "" : `<div style="color:#8a8a8a">No variables. Add one in the inspector.</div>`;
	return `<div data-node="${collection.path}" style="${BOARD}"><div style="font-size:15px;font-weight:600">${escapeHtml(collection.name)}</div>${head}${rows}${empty}</div>`;
}

export function renderTextStylesBoard(system: System): string {
	const rows = system.textStyles
		.map(
			(s) =>
				`<div data-node="${s.path}" style="display:grid;grid-template-columns:200px 1fr;gap:16px;align-items:baseline;padding:8px;margin:0 -8px;border-radius:6px"><span><span style="font-weight:500">${escapeHtml(s.name)}</span><br><span style="font-family:ui-monospace,monospace;font-size:10.5px;color:#888">${escapeHtml(s.classes)}</span></span><span class="type-${escapeHtml(s.name)}">The quick brown fox jumps over the lazy dog</span></div>`,
		)
		.join("");
	return `<div data-node="${system.textStylesPath ?? "text-styles"}" style="${BOARD};min-width:760px"><div style="font-size:15px;font-weight:600">Text styles</div>${rows || `<div style="color:#8a8a8a">No text styles yet.</div>`}</div>`;
}

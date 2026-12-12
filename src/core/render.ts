/**
 * Renders frames and component sets to HTML. Each element that comes from the page file
 * gets `data-node="<path>"`, so the editor maps a click in a frame back to its line.
 */
import { ICONS } from "./icons";
import { twMerge } from "tailwind-merge";
import {
	type Doc,
	type ElementNode,
	type Node,
	type Path,
	attrNumber,
	attrString,
	childPath,
	elements,
	isComponentTag,
	walk,
} from "./parse";

export type PropDef = { name: string; values: string[] | null; default: string };
export type VariantDef = { when: Record<string, string>; classes: string };
export type ComponentDef = {
	name: string;
	page: string;
	path: Path;
	line: number;
	props: PropDef[];
	variants: VariantDef[];
	body: ElementNode[];
	node: ElementNode;
};

export type Problem = { page: string; line: number; message: string; level: "error" | "warning" };

export type RenderContext = {
	page: string;
	components: Map<string, ComponentDef>;
	problems: Problem[];
};

const VOID_TAGS = new Set(["input", "img", "br", "hr", "meta", "link"]);
const PASS_THROUGH_SKIP = new Set(["goto", "class", "id", "name", "locked", "hidden"]);
/** Attributes of the design, not of the HTML. */
const DESIGN_ATTRS = new Set(["goto", "class", "name", "locked"]);

function escapeAttr(value: string): string {
	return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

export function escapeText(value: string): string {
	return value.replace(/&(?![a-zA-Z#][\w]*;)/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function collectComponents(page: string, doc: Doc, into: Map<string, ComponentDef>): void {
	elements(doc.children).forEach((node, index) => {
		if (node.tag !== "Component") return;
		const name = attrString(node, "name");
		if (!name) return;
		const props: PropDef[] = [];
		const variants: VariantDef[] = [];
		const body: ElementNode[] = [];
		for (const child of elements(node.children)) {
			if (child.tag === "Prop") {
				const values = attrString(child, "values")?.split(/\s+/).filter(Boolean) ?? null;
				props.push({
					name: attrString(child, "name") ?? "",
					values,
					default: attrString(child, "default") ?? values?.[0] ?? "",
				});
			} else if (child.tag === "Variant") {
				const when: Record<string, string> = {};
				for (const a of child.attrs) if (a.name !== "class") when[a.name] = String(a.value);
				variants.push({ when, classes: attrString(child, "class") ?? "" });
			} else {
				body.push(child);
			}
		}
		into.set(name, { name, page, path: String(index), line: node.line, props, variants, body, node });
	});
}

export function resolveGoto(page: string, target: string): string {
	return target.startsWith("#") ? `${page}${target}` : target;
}

type Scope = {
	/** Values of the component props, for `{{name}}` and `<Text prop>`. */
	props: Record<string, string> | null;
	/** Children of the instance, with their page paths. */
	slot: { nodes: Node[]; base: Path | null; scope: Scope } | null;
	depth: number;
};

const ROOT_SCOPE: Scope = { props: null, slot: null, depth: 0 };

function substitute(value: string, scope: Scope): string {
	if (!scope.props) return value;
	return value.replace(/\{\{\s*([\w-]+)\s*\}\}/g, (_, name: string) => scope.props?.[name] ?? "");
}

function renderChildren(nodes: Node[], base: Path | null, scope: Scope, ctx: RenderContext): string {
	let index = 0;
	let html = "";
	for (const node of nodes) {
		if (node.type === "text") {
			html += escapeText(substitute(node.value, scope));
		} else if (node.type === "element") {
			const path = base === null ? null : childPath(base, index);
			html += renderNode(node, path, scope, ctx);
			index++;
		}
	}
	return html;
}

function attrsHtml(attrs: Record<string, string | null>): string {
	let html = "";
	for (const [name, value] of Object.entries(attrs)) {
		if (value === null) continue;
		html += value === "" && name !== "class" ? ` ${name}` : ` ${name}="${escapeAttr(value)}"`;
	}
	return html;
}

function renderNode(node: ElementNode, path: Path | null, scope: Scope, ctx: RenderContext, extra?: { classes: string; attrs: Record<string, string | null> }): string {
	if (scope.depth > 12) return "";
	const pageLine = (message: string, level: Problem["level"] = "error") =>
		ctx.problems.push({ page: ctx.page, line: node.line, message, level });

	if (node.tag === "Slot") {
		if (scope.slot && scope.slot.nodes.length > 0) {
			return renderChildren(scope.slot.nodes, scope.slot.base, { ...scope.slot.scope, depth: scope.depth }, ctx);
		}
		return renderChildren(node.children, null, scope, ctx);
	}
	if (node.tag === "Text") {
		const name = attrString(node, "prop") ?? "";
		return escapeText(scope.props?.[name] ?? "");
	}
	if (node.tag === "Icon") {
		return iconSvg(node, path, scope, ctx, extra);
	}
	if (isComponentTag(node.tag)) {
		return renderInstance(node, path, scope, ctx, extra);
	}

	const attrs: Record<string, string | null> = {};
	for (const a of node.attrs) {
		if (DESIGN_ATTRS.has(a.name)) continue;
		attrs[a.name] = a.value === true ? "" : substitute(String(a.value), scope);
	}
	if (path && node.attrs.some((a) => a.name === "locked")) attrs["data-locked"] = "";
	const goto = attrString(node, "goto");
	const classes = twMerge(substitute(attrString(node, "class") ?? "", scope), extra?.classes ?? "");
	const all: Record<string, string | null> = { class: classes || null, ...attrs, ...extra?.attrs };
	all["data-node"] = path ?? extra?.attrs["data-node"] ?? null;
	all["data-goto"] = goto ? resolveGoto(ctx.page, goto) : (extra?.attrs["data-goto"] ?? null);
	if (node.tag === "input" || node.tag === "textarea") all.readonly = "";
	const open = `<${node.tag}${attrsHtml(all)}>`;
	if (VOID_TAGS.has(node.tag)) return open;
	return `${open}${renderChildren(node.children, path, scope, ctx)}</${node.tag}>`;
}

function iconSvg(node: ElementNode, path: Path | null, scope: Scope, ctx: RenderContext, extra?: { classes: string; attrs: Record<string, string | null> }): string {
	const name = substitute(attrString(node, "name") ?? "", scope);
	const key = name.replace(/(^|-)(\w)/g, (_, __, c: string) => c.toUpperCase());
	const data = ICONS.get(key);
	const classes = twMerge("size-4 shrink-0", substitute(attrString(node, "class") ?? "", scope), extra?.classes ?? "");
	const attrs = attrsHtml({
		class: classes,
		"data-node": path ?? extra?.attrs["data-node"] ?? null,
		"data-goto": extra?.attrs["data-goto"] ?? null,
	});
	if (!data) {
		ctx.problems.push({ page: ctx.page, line: node.line, message: `icon "${name}" is not a lucide icon`, level: "error" });
		return `<span${attrs}></span>`;
	}
	const children = data
		.map(([tag, props]) => `<${tag}${attrsHtml(Object.fromEntries(Object.entries(props).map(([k, v]) => [k, v === undefined ? null : String(v)])))}/>`)
		.join("");
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${attrs}>${children}</svg>`;
}

export function propValues(def: ComponentDef, node: ElementNode, ctx: RenderContext | null): Record<string, string> {
	const values: Record<string, string> = {};
	for (const prop of def.props) {
		const given = attrString(node, prop.name);
		if (given !== undefined && prop.values && !prop.values.includes(given) && ctx) {
			ctx.problems.push({
				page: ctx.page,
				line: node.line,
				message: `${def.name} ${prop.name}="${given}" is not one of: ${prop.values.join(", ")}`,
				level: "error",
			});
		}
		values[prop.name] = given ?? prop.default;
	}
	return values;
}

export function variantClasses(def: ComponentDef, values: Record<string, string>): string[] {
	return def.variants
		.filter((v) => Object.entries(v.when).every(([name, value]) => values[name] === value))
		.map((v) => v.classes);
}

function renderInstance(node: ElementNode, path: Path | null, scope: Scope, ctx: RenderContext, extra?: { classes: string; attrs: Record<string, string | null> }): string {
	const def = ctx.components.get(node.tag);
	const goto = attrString(node, "goto");
	const dataGoto = goto ? resolveGoto(ctx.page, goto) : (extra?.attrs["data-goto"] ?? null);
	if (!def) {
		ctx.problems.push({ page: ctx.page, line: node.line, message: `component <${node.tag}> does not exist`, level: "error" });
		return `<div${attrsHtml({ "data-node": path, class: "border border-dashed border-red-500 text-red-600 p-2 text-xs" })}>Unknown component ${escapeText(node.tag)}</div>`;
	}
	const raw: Record<string, string> = {};
	for (const a of node.attrs) raw[a.name] = a.value === true ? "true" : substitute(String(a.value), scope);
	const values = propValues(def, { ...node, attrs: node.attrs.map((a) => ({ ...a, value: raw[a.name] })) }, ctx);
	const known = new Set(def.props.map((p) => p.name));
	for (const a of node.attrs) {
		if (!known.has(a.name) && !PASS_THROUGH_SKIP.has(a.name)) {
			ctx.problems.push({ page: ctx.page, line: node.line, message: `<${def.name}> has no prop "${a.name}"`, level: "warning" });
		}
	}
	const classes = twMerge(...variantClasses(def, values), substitute(attrString(node, "class") ?? "", scope), extra?.classes ?? "");
	const inner: Scope = {
		props: values,
		slot: { nodes: node.children, base: path, scope },
		depth: scope.depth + 1,
	};
	const [root, ...rest] = def.body;
	if (!root) return "";
	const rootHtml = renderNode(root, null, inner, ctx, {
		classes,
		attrs: {
			"data-node": path ?? extra?.attrs["data-node"] ?? null,
			"data-goto": dataGoto,
			"data-instance": def.name,
			hidden: node.attrs.some((a) => a.name === "hidden") ? "" : (extra?.attrs.hidden ?? null),
			"data-locked": node.attrs.some((a) => a.name === "locked") ? "" : (extra?.attrs["data-locked"] ?? null),
		},
	});
	return rootHtml + rest.map((n) => renderNode(n, null, inner, ctx)).join("");
}

// ── Frames and component sets ───────────────────────────────────

export type FrameInfo = {
	page: string;
	id: string;
	name: string;
	path: Path;
	sectionPath: Path | null;
	x: number;
	y: number;
	w: number;
	h: number;
	line: number;
	node: ElementNode;
};

export type SectionInfo = { name: string; path: Path; x: number; y: number; line: number; frames: FrameInfo[] };

export function framesOf(page: string, doc: Doc): { sections: SectionInfo[]; frames: FrameInfo[] } {
	const sections: SectionInfo[] = [];
	const frames: FrameInfo[] = [];
	const frameOf = (node: ElementNode, path: Path, section: SectionInfo | null): FrameInfo => ({
		page,
		id: attrString(node, "id") ?? path,
		name: attrString(node, "name") ?? attrString(node, "id") ?? "Frame",
		path,
		sectionPath: section?.path ?? null,
		x: (section?.x ?? 0) + attrNumber(node, "x"),
		y: (section?.y ?? 0) + attrNumber(node, "y"),
		w: attrNumber(node, "w", 1440),
		h: attrNumber(node, "h", 900),
		line: node.line,
		node,
	});
	elements(doc.children).forEach((node, index) => {
		const path = String(index);
		if (node.tag === "Section") {
			const section: SectionInfo = {
				name: attrString(node, "name") ?? "Section",
				path,
				x: attrNumber(node, "x"),
				y: attrNumber(node, "y"),
				line: node.line,
				frames: [],
			};
			elements(node.children).forEach((child, childIndex) => {
				if (child.tag === "Frame") section.frames.push(frameOf(child, childPath(path, childIndex), section));
			});
			sections.push(section);
			frames.push(...section.frames);
		} else if (node.tag === "Frame") {
			frames.push(frameOf(node, path, null));
		}
	});
	return { sections, frames };
}

export function renderFrame(frame: FrameInfo, ctx: RenderContext): string {
	const classes = attrString(frame.node, "class") ?? "";
	const attrs = attrsHtml({
		"data-node": frame.path,
		"data-frame": frame.id,
		"data-theme": attrString(frame.node, "theme") ?? null,
		class: twMerge("relative overflow-hidden", classes),
		style: `width:${frame.w}px;height:${frame.h}px`,
	});
	return `<div${attrs}>${renderChildren(frame.node.children, frame.path, ROOT_SCOPE, ctx)}</div>`;
}

/** Every combination of the props that have a list of values, at most `limit`. */
export function variantCombinations(def: ComponentDef, limit = 36): Record<string, string>[] {
	let combos: Record<string, string>[] = [{}];
	for (const prop of def.props) {
		if (!prop.values) continue;
		const next: Record<string, string>[] = [];
		for (const combo of combos) for (const value of prop.values) next.push({ ...combo, [prop.name]: value });
		combos = next.slice(0, limit);
	}
	return combos;
}

/** The component set: one cell per variant combination, all of it selectable as the Component. */
export function renderComponentSet(def: ComponentDef, ctx: RenderContext): string {
	const cells = variantCombinations(def).map((combo) => {
		const label = Object.entries(combo)
			.map(([k, v]) => `${k}=${v}`)
			.join(", ");
		const attrs = Object.entries(combo).map(([k, v]) => ({ name: k, value: v, start: 0, end: 0 }));
		for (const prop of def.props) {
			if (!prop.values) attrs.push({ name: prop.name, value: prop.default || prop.name, start: 0, end: 0 });
		}
		const instance: ElementNode = { ...def.node, tag: def.name, attrs, children: [] };
		const html = renderInstance(instance, null, ROOT_SCOPE, { ...ctx, problems: [] });
		return `<div style="display:flex;flex-direction:column;gap:8px;align-items:flex-start"><div style="font:11px/1.3 ui-sans-serif,system-ui;color:#8a8f98">${escapeText(label || def.name)}</div><div>${html}</div></div>`;
	});
	return `<div data-node="${def.path}" data-component="${escapeAttr(def.name)}" style="display:inline-grid;grid-template-columns:repeat(${Math.min(4, Math.max(1, cells.length))},max-content);gap:24px 32px;padding:24px;background:var(--background, #fff)">${cells.join("")}</div>`;
}

export function allPaths(doc: Doc): Path[] {
	const paths: Path[] = [];
	walk(doc.children, (_, path) => paths.push(path));
	return paths;
}

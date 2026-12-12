/**
 * Renders frames and component sets to HTML. Each element that comes from the page file
 * gets `data-node="<path>"`, so the editor maps a click in a frame back to its line.
 */
import { twMerge } from "tailwind-merge";
import { type Group, collectGroups, isNeverShown } from "./hidden";
import { iconByFileName } from "./icons";
import { type DesignTree, type ElementNode, type Node, type Path, numberAttribute, stringAttribute, childPath, elements, isComponentTag } from "./parse";

export type PropDefinition = { name: string; values: string[] | null; default: string };
export type VariantDefinition = { when: Record<string, string>; classes: string };
export type ComponentDefinition = {
	name: string;
	page: string;
	path: Path;
	line: number;
	props: PropDefinition[];
	variants: VariantDefinition[];
	body: ElementNode[];
	node: ElementNode;
};

export type Problem = { page: string; line: number; message: string; level: "error" | "warning" };

export type RenderContext = {
	page: string;
	components: Map<string, ComponentDefinition>;
	problems: Problem[];
};

/** The attributes that every layer can carry. On an instance they are not props. */
export const LAYER_ATTRIBUTES = ["class", "goto", "name", "hidden", "locked"];

const VOID_TAGS = new Set(["input", "img", "br", "hr", "meta", "link"]);
const INSTANCE_ATTRIBUTES_THAT_ARE_NOT_PROPS = new Set([...LAYER_ATTRIBUTES, "id"]);
/** Attributes of the design, not of the HTML. */
const DESIGN_ATTRIBUTES = new Set(["goto", "class", "name", "locked"]);

/** What an instance passes to the root element of its component. */
type InstanceRoot = { classes: string; attributes: Record<string, string | null> };

export function escapeHtml(value: string): string {
	return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

export function escapeText(value: string): string {
	return value.replace(/&(?![a-zA-Z#][\w]*;)/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function reportProblem(context: RenderContext, node: ElementNode, message: string, level: Problem["level"] = "error"): void {
	context.problems.push({ page: context.page, line: node.line, message, level });
}

export function collectComponents(page: string, designTree: DesignTree, into: Map<string, ComponentDefinition>): void {
	elements(designTree.children).forEach((node, index) => {
		if (node.tag !== "Component") return;
		const name = stringAttribute(node, "name");
		if (!name) return;
		const props: PropDefinition[] = [];
		const variants: VariantDefinition[] = [];
		const body: ElementNode[] = [];
		for (const child of elements(node.children)) {
			if (child.tag === "Prop") {
				const values = stringAttribute(child, "values")?.split(/\s+/).filter(Boolean) ?? null;
				props.push({
					name: stringAttribute(child, "name") ?? "",
					values,
					default: stringAttribute(child, "default") ?? values?.[0] ?? "",
				});
			} else if (child.tag === "Variant") {
				const when: Record<string, string> = {};
				for (const attribute of child.attributes) if (attribute.name !== "class") when[attribute.name] = String(attribute.value);
				variants.push({ when, classes: stringAttribute(child, "class") ?? "" });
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
	enclosingGroups: Group[];
};

const ROOT_SCOPE: Scope = { props: null, slot: null, depth: 0, enclosingGroups: [] };

function substitute(value: string, scope: Scope): string {
	if (!scope.props) return value;
	return value.replace(/\{\{\s*([\w-]+)\s*\}\}/g, (_, name: string) => scope.props?.[name] ?? "");
}

function renderChildren(nodes: Node[], base: Path | null, scope: Scope, context: RenderContext): string {
	let index = 0;
	let html = "";
	for (const node of nodes) {
		if (node.type === "text") {
			html += escapeText(substitute(node.value, scope));
		} else if (node.type === "element") {
			const path = base === null ? null : childPath(base, index);
			html += renderNode(node, path, scope, context);
			index++;
		}
	}
	return html;
}

function attributesHtml(attributes: Record<string, string | null>): string {
	let html = "";
	for (const [name, value] of Object.entries(attributes)) {
		if (value === null) continue;
		html += value === "" && name !== "class" ? ` ${name}` : ` ${name}="${escapeHtml(value)}"`;
	}
	return html;
}

function renderNode(node: ElementNode, path: Path | null, scope: Scope, context: RenderContext, instanceRoot?: InstanceRoot): string {
	if (scope.depth > 12) return "";
	if (node.tag === "Slot") {
		if (scope.slot && scope.slot.nodes.length > 0) {
			return renderChildren(scope.slot.nodes, scope.slot.base, { ...scope.slot.scope, depth: scope.depth, enclosingGroups: scope.enclosingGroups }, context);
		}
		return renderChildren(node.children, null, scope, context);
	}
	if (node.tag === "Text") {
		const name = stringAttribute(node, "prop") ?? "";
		return escapeText(scope.props?.[name] ?? "");
	}
	if (node.tag === "Icon") {
		return iconSvg(node, path, scope, context, instanceRoot);
	}
	if (isComponentTag(node.tag)) {
		return renderInstance(node, path, scope, context, instanceRoot);
	}

	const attributes: Record<string, string | null> = {};
	for (const attribute of node.attributes) {
		if (DESIGN_ATTRIBUTES.has(attribute.name)) continue;
		attributes[attribute.name] = attribute.value === true ? "" : substitute(String(attribute.value), scope);
	}
	if (path && node.attributes.some((attribute) => attribute.name === "locked")) attributes["data-locked"] = "";
	const goto = stringAttribute(node, "goto");
	const classes = twMerge(substitute(stringAttribute(node, "class") ?? "", scope), instanceRoot?.classes ?? "");
	const all: Record<string, string | null> = { class: classes || null, ...attributes, ...instanceRoot?.attributes };
	all["data-node"] = path ?? instanceRoot?.attributes["data-node"] ?? null;
	all["data-goto"] = goto ? resolveGoto(context.page, goto) : (instanceRoot?.attributes["data-goto"] ?? null);
	if (node.tag === "input" || node.tag === "textarea") all.readonly = "";
	const open = `<${node.tag}${attributesHtml(all)}>`;
	if (VOID_TAGS.has(node.tag)) return open;
	const ownGroups = collectGroups(classes, all);
	const childScope = ownGroups.length > 0 ? { ...scope, enclosingGroups: [...scope.enclosingGroups, ...ownGroups] } : scope;
	const children = renderChildren(node.children, path, childScope, context);
	// An element that is never shown stays, so selectors such as `space-y` see the same siblings. Its children render only for their problems.
	return `${open}${isNeverShown(classes, scope.enclosingGroups) ? "" : children}</${node.tag}>`;
}

function iconSvg(node: ElementNode, path: Path | null, scope: Scope, context: RenderContext, instanceRoot?: InstanceRoot): string {
	const name = substitute(stringAttribute(node, "name") ?? "", scope);
	const iconNode = iconByFileName(name);
	const classes = twMerge("size-4 shrink-0", substitute(stringAttribute(node, "class") ?? "", scope), instanceRoot?.classes ?? "");
	const attributes = attributesHtml({
		class: classes,
		"data-node": path ?? instanceRoot?.attributes["data-node"] ?? null,
		"data-goto": instanceRoot?.attributes["data-goto"] ?? null,
	});
	if (!iconNode) {
		reportProblem(context, node, `icon "${name}" is not a lucide icon`);
		return `<span${attributes}></span>`;
	}
	const shapes = isNeverShown(classes, scope.enclosingGroups) ? [] : iconNode;
	const children = shapes
		.map(([tag, props]) => `<${tag}${attributesHtml(Object.fromEntries(Object.entries(props).map(([key, value]) => [key, value === undefined ? null : String(value)])))}/>`)
		.join("");
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${attributes}>${children}</svg>`;
}

/** The value of each prop: the given value, else the default. A value outside the prop's list is a problem. */
function propValues(componentDefinition: ComponentDefinition, given: Record<string, string>, node: ElementNode, context: RenderContext): Record<string, string> {
	const values: Record<string, string> = {};
	for (const prop of componentDefinition.props) {
		const value = given[prop.name];
		if (value !== undefined && prop.values && !prop.values.includes(value)) {
			reportProblem(context, node, `${componentDefinition.name} ${prop.name}="${value}" is not one of: ${prop.values.join(", ")}`);
		}
		values[prop.name] = value ?? prop.default;
	}
	return values;
}

function variantClasses(componentDefinition: ComponentDefinition, values: Record<string, string>): string[] {
	return componentDefinition.variants
		.filter((variant) => Object.entries(variant.when).every(([name, value]) => values[name] === value))
		.map((variant) => variant.classes);
}

function renderInstance(node: ElementNode, path: Path | null, scope: Scope, context: RenderContext, instanceRoot?: InstanceRoot): string {
	const componentDefinition = context.components.get(node.tag);
	const goto = stringAttribute(node, "goto");
	const dataGoto = goto ? resolveGoto(context.page, goto) : (instanceRoot?.attributes["data-goto"] ?? null);
	if (!componentDefinition) {
		reportProblem(context, node, `component <${node.tag}> does not exist`);
		return `<div${attributesHtml({ "data-node": path, class: "border border-dashed border-red-500 text-red-600 p-2 text-xs" })}>Unknown component ${escapeText(node.tag)}</div>`;
	}
	const given: Record<string, string> = {};
	for (const attribute of node.attributes) given[attribute.name] = attribute.value === true ? "true" : substitute(String(attribute.value), scope);
	const values = propValues(componentDefinition, given, node, context);
	const propNames = new Set(componentDefinition.props.map((prop) => prop.name));
	for (const attribute of node.attributes) {
		if (!propNames.has(attribute.name) && !INSTANCE_ATTRIBUTES_THAT_ARE_NOT_PROPS.has(attribute.name)) {
			reportProblem(context, node, `<${componentDefinition.name}> has no prop "${attribute.name}"`, "warning");
		}
	}
	const classes = twMerge(...variantClasses(componentDefinition, values), substitute(stringAttribute(node, "class") ?? "", scope), instanceRoot?.classes ?? "");
	const inner: Scope = {
		props: values,
		slot: { nodes: node.children, base: path, scope },
		depth: scope.depth + 1,
		enclosingGroups: scope.enclosingGroups,
	};
	const [root, ...rest] = componentDefinition.body;
	if (!root) return "";
	const hasAttribute = (name: string) => node.attributes.some((attribute) => attribute.name === name);
	const rootHtml = renderNode(root, null, inner, context, {
		classes,
		attributes: {
			"data-node": path ?? instanceRoot?.attributes["data-node"] ?? null,
			"data-goto": dataGoto,
			"data-instance": componentDefinition.name,
			hidden: hasAttribute("hidden") ? "" : (instanceRoot?.attributes.hidden ?? null),
			"data-locked": hasAttribute("locked") ? "" : (instanceRoot?.attributes["data-locked"] ?? null),
		},
	});
	return rootHtml + rest.map((restNode) => renderNode(restNode, null, inner, context)).join("");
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

export function sectionsAndFrames(page: string, designTree: DesignTree): { sections: SectionInfo[]; frames: FrameInfo[] } {
	const sections: SectionInfo[] = [];
	const frames: FrameInfo[] = [];
	const frameInfo = (node: ElementNode, path: Path, section: SectionInfo | null): FrameInfo => ({
		page,
		id: stringAttribute(node, "id") ?? path,
		name: stringAttribute(node, "name") ?? stringAttribute(node, "id") ?? "Frame",
		path,
		sectionPath: section?.path ?? null,
		x: (section?.x ?? 0) + numberAttribute(node, "x"),
		y: (section?.y ?? 0) + numberAttribute(node, "y"),
		w: numberAttribute(node, "w", 1440),
		h: numberAttribute(node, "h", 900),
		line: node.line,
		node,
	});
	elements(designTree.children).forEach((node, index) => {
		const path = String(index);
		if (node.tag === "Section") {
			const section: SectionInfo = {
				name: stringAttribute(node, "name") ?? "Section",
				path,
				x: numberAttribute(node, "x"),
				y: numberAttribute(node, "y"),
				line: node.line,
				frames: [],
			};
			elements(node.children).forEach((child, childIndex) => {
				if (child.tag === "Frame") section.frames.push(frameInfo(child, childPath(path, childIndex), section));
			});
			sections.push(section);
			frames.push(...section.frames);
		} else if (node.tag === "Frame") {
			frames.push(frameInfo(node, path, null));
		}
	});
	return { sections, frames };
}

export function renderFrame(frame: FrameInfo, context: RenderContext): string {
	const classes = stringAttribute(frame.node, "class") ?? "";
	const attributes = attributesHtml({
		"data-node": frame.path,
		"data-frame": frame.id,
		"data-theme": stringAttribute(frame.node, "theme") ?? null,
		class: twMerge("relative overflow-hidden", classes),
		style: `width:${frame.w}px;height:${frame.h}px`,
	});
	const theme = stringAttribute(frame.node, "theme") ?? null;
	const frameScope = { ...ROOT_SCOPE, enclosingGroups: collectGroups(classes, { "data-theme": theme }) };
	return `<div${attributes}>${renderChildren(frame.node.children, frame.path, frameScope, context)}</div>`;
}

/** Every combination of the props that have a list of values, at most `limit`. */
function variantCombinations(componentDefinition: ComponentDefinition, limit = 36): Record<string, string>[] {
	let combinations: Record<string, string>[] = [{}];
	for (const prop of componentDefinition.props) {
		if (!prop.values) continue;
		const next: Record<string, string>[] = [];
		for (const combination of combinations) for (const value of prop.values) next.push({ ...combination, [prop.name]: value });
		combinations = next.slice(0, limit);
	}
	return combinations;
}

/** The component set: one cell per variant combination, all of it selectable as the Component. */
export function renderComponentSet(componentDefinition: ComponentDefinition, context: RenderContext): string {
	const cells = variantCombinations(componentDefinition).map((combination) => {
		const label = Object.entries(combination)
			.map(([name, value]) => `${name}=${value}`)
			.join(", ");
		const attributes = Object.entries(combination).map(([name, value]) => ({ name, value, start: 0, end: 0 }));
		for (const prop of componentDefinition.props) {
			if (!prop.values) attributes.push({ name: prop.name, value: prop.default || prop.name, start: 0, end: 0 });
		}
		const instance: ElementNode = { ...componentDefinition.node, tag: componentDefinition.name, attributes: attributes, children: [] };
		const html = renderInstance(instance, null, ROOT_SCOPE, { ...context, problems: [] });
		return `<div style="display:flex;flex-direction:column;gap:8px;align-items:flex-start"><div style="font:11px/1.3 ui-sans-serif,system-ui;color:#8a8f98">${escapeText(label || componentDefinition.name)}</div><div>${html}</div></div>`;
	});
	return `<div data-node="${componentDefinition.path}" data-component="${escapeHtml(componentDefinition.name)}" style="display:inline-grid;grid-template-columns:repeat(${Math.min(4, Math.max(1, cells.length))},max-content);gap:24px 32px;padding:24px;background:var(--background, #fff)">${cells.join("")}</div>`;
}

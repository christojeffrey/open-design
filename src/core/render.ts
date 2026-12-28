/**
 * Renders frames and component sets to HTML. Each element that comes from the page file
 * gets `data-node="<path>"`, so the editor maps a click in a frame back to its line.
 */
import { twMerge } from "tailwind-merge";
import { DEFAULT_FRAME_SIZE, frameKey } from "./frames";
import { type TailwindGroup, collectGroups, isNeverShown } from "./hidden";
import { iconByKebabName } from "./icons";
import { type AttributeValue, type DesignTree, type ElementNode, type Node, type Path, numberAttribute, stringAttribute, childPath, elements, isComponentTag, hasAttribute, attributesExceptClass, DOCUMENT_ROOT } from "./parse";

export const LAYER_ATTRIBUTES = ["class", "goto", "note-ids", "name", "hidden", "locked"];

const VOID_TAGS = new Set(["input", "img", "br", "hr", "meta", "link"]);
const LEAF_TAGS = new Set(["input", "img", "br", "hr", "Icon", "Text", "Prop", "Variant", "Slot", "Variable", "TextStyle"]);
const INSTANCE_ATTRIBUTES_THAT_ARE_NOT_PROPS = new Set([...LAYER_ATTRIBUTES, "id"]);
const NON_HTML_ATTRIBUTES = new Set(["goto", "note-ids", "class", "name", "locked"]);
const MAX_VARIANT_CELLS = 36;
const NO_PAGE_PATH = null;
const NO_SECTION = null;
const ROOT_SCOPE: RenderScope = { instance: null, depth: 0, enclosingGroups: [] };

export type PropDefinition = { name: string; values: string[] | null; default: string };
type VariantDefinition = { when: Record<string, string>; classes: string };
export type ComponentDefinition = {
	name: string;
	pageName: string;
	path: Path;
	line: number;
	props: PropDefinition[];
	variants: VariantDefinition[];
	body: ElementNode[];
	node: ElementNode;
};

export type Problem = { pageName: string; line: number; message: string; level: "error" | "warning" };

export type RenderContext = {
	pageName: string;
	components: Map<string, ComponentDefinition>;
};

export type Frame = {
	pageName: string;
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

export type Section = { name: string; path: Path; x: number; y: number };

type RenderedHtml = { html: string; problems: Problem[] };

type InstanceRootAttributes = {
	"data-node": string | null;
	"data-goto": string | null;
	"data-note-ids": string | null;
	"data-instance": string;
	hidden: string | null;
	"data-locked": string | null;
};

type InstanceRootOverrides = { classes: string; attributes: InstanceRootAttributes };

type RenderScope = {
	/** The instance whose component is rendering, null outside a component. */
	instance: {
		props: Record<string, string>;
		slot: { instanceChildren: Node[]; instancePath: Path | null; scope: RenderScope };
	} | null;
	depth: number;
	enclosingGroups: TailwindGroup[];
};

export function escapeHtml(value: string): string {
	return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

export function collectComponents(pageName: string, designTree: DesignTree): ComponentDefinition[] {
	return elements(designTree.children).flatMap((node, index) => {
		if (node.tag !== "Component") return [];
		const name = stringAttribute(node, "name");
		if (!name) return [];
		const path = childPath(DOCUMENT_ROOT, index);
		return [readComponent(name, pageName, path, node)];
	});
}

export function variantPropNames(definition: ComponentDefinition): string[] {
	return definition.props.filter((prop) => prop.values).map((prop) => prop.name);
}

export function canHaveChildren(node: ElementNode, components: Map<string, ComponentDefinition>): boolean {
	if (LEAF_TAGS.has(node.tag)) return false;
	if (node.tag === "Frame" || node.tag === "Section" || node.tag === "Component" || node.tag === "Collection") return true;
	if (isComponentTag(node.tag)) return componentHasSlot(node.tag, components);
	return true;
}

export function componentHasSlot(componentName: string, components: Map<string, ComponentDefinition>): boolean {
	const definition = components.get(componentName);
	if (!definition) return false;
	const hasSlot = (nodes: ElementNode[]): boolean =>
		nodes.some((node) => {
			const children = elements(node.children);
			return node.tag === "Slot" || hasSlot(children);
		});
	return hasSlot(definition.body);
}

export function gotoFrameKey(pageName: string, goto: string): string {
	if (!goto.startsWith("#")) return goto;
	const frameId = goto.slice(1);
	return frameKey(pageName, frameId);
}

// ── Frames and component sets ───────────────────────────────────

export function sectionsAndFrames(pageName: string, designTree: DesignTree): { sections: Section[]; frames: Frame[] } {
	const sections: Section[] = [];
	const frames: Frame[] = [];
	elements(designTree.children).forEach((node, index) => {
		const path = childPath(DOCUMENT_ROOT, index);
		if (node.tag === "Section") {
			const section: Section = {
				name: stringAttribute(node, "name") ?? "Section",
				path,
				x: numberAttribute(node, "x"),
				y: numberAttribute(node, "y"),
			};
			sections.push(section);
			elements(node.children).forEach((child, childIndex) => {
				if (child.tag !== "Frame") return;
				const framePath = childPath(path, childIndex);
				const frame = readFrame(pageName, child, framePath, section);
				frames.push(frame);
			});
		} else if (node.tag === "Frame") {
			const frame = readFrame(pageName, node, path, NO_SECTION);
			frames.push(frame);
		}
	});
	return { sections, frames };
}

export function frameMarkup(pageText: string, frame: Frame): string {
	return pageText.slice(frame.node.start, frame.node.end);
}

export function renderFrameElement(frame: Frame, context: RenderContext): RenderedHtml {
	const classes = stringAttribute(frame.node, "class") ?? "";
	const mode = stringAttribute(frame.node, "theme") ?? null;
	const frameClasses = twMerge("relative overflow-hidden", classes);
	const attributes = attributesHtml({
		"data-node": frame.path,
		"data-frame": frame.id,
		"data-theme": mode,
		class: frameClasses,
		style: `width:${frame.w}px;height:${frame.h}px`,
	});
	const enclosingGroups = collectGroups(classes, { "data-theme": mode });
	const frameScope = { ...ROOT_SCOPE, enclosingGroups };
	const children = renderChildren(frame.node.children, frame.path, frameScope, context);
	return { html: `<div${attributes}>${children.html}</div>`, problems: children.problems };
}

/** A click anywhere in the set selects the Component: only the wrapper has data-node. */
export function renderComponentSetElementHtml(definition: ComponentDefinition, context: RenderContext): string {
	const cells = variantCombinations(definition).map((combination) => variantCellHtml(definition, combination, context));
	const nonZeroCellCount = Math.max(1, cells.length);
	const columnCount = Math.min(4, nonZeroCellCount);
	const componentName = escapeHtml(definition.name);
	return `<div data-node="${definition.path}" data-component="${componentName}" style="display:inline-grid;grid-template-columns:repeat(${columnCount},max-content);gap:24px 32px;padding:24px;background:var(--background, #fff)">${cells.join("")}</div>`;
}

function readFrame(pageName: string, node: ElementNode, path: Path, section: Section | null): Frame {
	return {
		pageName,
		id: stringAttribute(node, "id") ?? path,
		name: stringAttribute(node, "name") ?? stringAttribute(node, "id") ?? "Frame",
		path,
		sectionPath: section?.path ?? null,
		x: (section?.x ?? 0) + numberAttribute(node, "x"),
		y: (section?.y ?? 0) + numberAttribute(node, "y"),
		w: numberAttribute(node, "w", DEFAULT_FRAME_SIZE.w),
		h: numberAttribute(node, "h", DEFAULT_FRAME_SIZE.h),
		line: node.line,
		node,
	};
}

function readComponent(name: string, pageName: string, path: Path, node: ElementNode): ComponentDefinition {
	const props: PropDefinition[] = [];
	const variants: VariantDefinition[] = [];
	const body: ElementNode[] = [];
	for (const child of elements(node.children)) {
		if (child.tag === "Prop") {
			const prop = readProp(child);
			props.push(prop);
		} else if (child.tag === "Variant") {
			const variant = readVariant(child);
			variants.push(variant);
		} else {
			body.push(child);
		}
	}
	return { name, pageName, path, line: node.line, props, variants, body, node };
}

function readProp(node: ElementNode): PropDefinition {
	const values = stringAttribute(node, "values")?.split(/\s+/).filter(Boolean) ?? null;
	return {
		name: stringAttribute(node, "name") ?? "",
		values,
		default: stringAttribute(node, "default") ?? values?.[0] ?? "",
	};
}

function readVariant(node: ElementNode): VariantDefinition {
	const when: Record<string, string> = {};
	for (const attribute of attributesExceptClass(node)) when[attribute.name] = String(attribute.value);
	return { when, classes: stringAttribute(node, "class") ?? "" };
}

function escapeText(value: string): string {
	return value.replace(/&(?![a-zA-Z#][\w]*;)/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function problemAt(context: RenderContext, node: ElementNode, message: string, level: Problem["level"] = "error"): Problem {
	return { pageName: context.pageName, line: node.line, message, level };
}

function joinRendered(parts: RenderedHtml[]): RenderedHtml {
	const html = parts.map((part) => part.html).join("");
	const problems = parts.flatMap((part) => part.problems);
	return { html, problems };
}

function substitute(value: string, scope: RenderScope): string {
	const props = scope.instance?.props;
	if (!props) return value;
	return value.replace(/\{\{\s*([\w-]+)\s*\}\}/g, (_, name: string) => props[name] ?? "");
}

function substituteValue(value: AttributeValue, scope: RenderScope): string {
	const text = String(value);
	return substitute(text, scope);
}

function substituteAttribute(node: ElementNode, name: string, scope: RenderScope): string {
	const value = stringAttribute(node, name) ?? "";
	return substitute(value, scope);
}

function renderChildren(nodes: Node[], parent: Path | null, scope: RenderScope, context: RenderContext): RenderedHtml {
	let index = 0;
	const parts: RenderedHtml[] = [];
	for (const node of nodes) {
		if (node.type === "text") {
			const value = substitute(node.value, scope);
			const escaped = escapeText(value);
			const html = `${node.hasSpaceBefore ? " " : ""}${escaped}${node.hasSpaceAfter ? " " : ""}`;
			parts.push({ html, problems: [] });
		} else if (node.type === "element") {
			const path = parent === null ? null : childPath(parent, index);
			const rendered = renderNode(node, path, scope, context);
			parts.push(rendered);
			index++;
		}
	}
	return joinRendered(parts);
}

function attributesHtml(attributes: Record<string, string | null>): string {
	let html = "";
	for (const [name, value] of Object.entries(attributes)) {
		if (value === null) continue;
		if (value === "" && name !== "class") {
			html += ` ${name}`;
		} else {
			const escaped = escapeHtml(value);
			html += ` ${name}="${escaped}"`;
		}
	}
	return html;
}

function renderNode(node: ElementNode, path: Path | null, scope: RenderScope, context: RenderContext, instanceRoot?: InstanceRootOverrides): RenderedHtml {
	if (scope.depth > 12) return { html: "", problems: [] };
	if (node.tag === "Slot") return renderSlot(node, scope, context);
	if (node.tag === "Text") {
		const name = stringAttribute(node, "prop") ?? "";
		const html = escapeText(scope.instance?.props[name] ?? "");
		return { html, problems: [] };
	}
	if (node.tag === "Icon") return renderIcon(node, path, scope, context, instanceRoot);
	if (isComponentTag(node.tag)) return renderInstance(node, path, scope, context, instanceRoot);
	return renderHtmlElement(node, path, scope, context, instanceRoot);
}

function renderSlot(node: ElementNode, scope: RenderScope, context: RenderContext): RenderedHtml {
	const slot = scope.instance?.slot;
	if (!slot || slot.instanceChildren.length === 0) return renderChildren(node.children, NO_PAGE_PATH, scope, context);
	const slotScope = { ...slot.scope, depth: scope.depth, enclosingGroups: scope.enclosingGroups };
	return renderChildren(slot.instanceChildren, slot.instancePath, slotScope, context);
}

function renderHtmlElement(node: ElementNode, path: Path | null, scope: RenderScope, context: RenderContext, instanceRoot?: InstanceRootOverrides): RenderedHtml {
	const attributes: Record<string, string | null> = {};
	for (const attribute of node.attributes) {
		// The browser keeps one `<details>` open among those with the same name.
		const isDetailsName = node.tag === "details" && attribute.name === "name";
		if (NON_HTML_ATTRIBUTES.has(attribute.name) && !isDetailsName) continue;
		attributes[attribute.name] = attribute.value === true ? "" : substituteValue(attribute.value, scope);
	}
	if (path && hasAttribute(node, "locked")) attributes["data-locked"] = "";
	const goto = stringAttribute(node, "goto");
	const ownClasses = substituteAttribute(node, "class", scope);
	const classes = twMerge(ownClasses, instanceRoot?.classes ?? "");
	const htmlAttributes: Record<string, string | null> = { class: classes || null, ...attributes, ...instanceRoot?.attributes };
	htmlAttributes["data-node"] = path ?? instanceRoot?.attributes["data-node"] ?? null;
	htmlAttributes["data-goto"] = goto ? gotoFrameKey(context.pageName, goto) : (instanceRoot?.attributes["data-goto"] ?? null);
	htmlAttributes["data-note-ids"] = stringAttribute(node, "note-ids") ?? instanceRoot?.attributes["data-note-ids"] ?? null;
	if (node.tag === "input" || node.tag === "textarea") htmlAttributes.readonly = "";
	const openAttributes = attributesHtml(htmlAttributes);
	const open = `<${node.tag}${openAttributes}>`;
	if (VOID_TAGS.has(node.tag)) return { html: open, problems: [] };
	const ownGroups = collectGroups(classes, htmlAttributes);
	const childScope = ownGroups.length > 0 ? { ...scope, enclosingGroups: [...scope.enclosingGroups, ...ownGroups] } : scope;
	const children = renderChildren(node.children, path, childScope, context);
	// An element that is never shown stays, so selectors such as `space-y` see the same siblings. Its children render only for their problems.
	const shownChildren = isNeverShown(classes, scope.enclosingGroups) ? "" : children.html;
	return { html: `${open}${shownChildren}</${node.tag}>`, problems: children.problems };
}

function renderIcon(node: ElementNode, path: Path | null, scope: RenderScope, context: RenderContext, instanceRoot?: InstanceRootOverrides): RenderedHtml {
	const name = substituteAttribute(node, "name", scope);
	const iconNode = iconByKebabName(name);
	const ownClasses = substituteAttribute(node, "class", scope);
	const classes = twMerge("size-4 shrink-0", ownClasses, instanceRoot?.classes ?? "");
	const attributes = attributesHtml({
		class: classes,
		"data-node": path ?? instanceRoot?.attributes["data-node"] ?? null,
		"data-goto": instanceRoot?.attributes["data-goto"] ?? null,
	});
	if (!iconNode) {
		const problem = problemAt(context, node, `icon "${name}" is not a lucide icon`);
		return { html: `<span${attributes}></span>`, problems: [problem] };
	}
	const shapes = isNeverShown(classes, scope.enclosingGroups) ? [] : iconNode;
	const children = shapes.map(([tag, props]) => shapeHtml(tag, props)).join("");
	const html = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${attributes}>${children}</svg>`;
	return { html, problems: [] };
}

function shapeHtml(tag: string, props: Record<string, string | number | undefined>): string {
	const entries = Object.entries(props).map(([key, value]) => [key, value === undefined ? null : String(value)] as const);
	const attributes = Object.fromEntries(entries);
	const html = attributesHtml(attributes);
	return `<${tag}${html}/>`;
}

function propValues(definition: ComponentDefinition, given: Record<string, string>, node: ElementNode, context: RenderContext): { values: Record<string, string>; problems: Problem[] } {
	const values: Record<string, string> = {};
	const problems: Problem[] = [];
	for (const prop of definition.props) {
		const value = given[prop.name];
		if (value !== undefined && prop.values && !prop.values.includes(value)) {
			const allowedValues = prop.values.join(", ");
			const problem = problemAt(context, node, `${definition.name} ${prop.name}="${value}" is not one of: ${allowedValues}`);
			problems.push(problem);
		}
		values[prop.name] = value ?? prop.default;
	}
	return { values, problems };
}

function unknownPropProblems(definition: ComponentDefinition, node: ElementNode, context: RenderContext): Problem[] {
	const names = definition.props.map((prop) => prop.name);
	const propNames = new Set(names);
	return node.attributes
		.filter((attribute) => !propNames.has(attribute.name) && !INSTANCE_ATTRIBUTES_THAT_ARE_NOT_PROPS.has(attribute.name))
		.map((attribute) => problemAt(context, node, `<${definition.name}> has no prop "${attribute.name}"`, "warning"));
}

function variantClasses(definition: ComponentDefinition, values: Record<string, string>): string[] {
	return definition.variants
		.filter((variant) => Object.entries(variant.when).every(([name, value]) => values[name] === value))
		.map((variant) => variant.classes);
}

function unknownComponent(node: ElementNode, path: Path | null, context: RenderContext): RenderedHtml {
	const attributes = attributesHtml({ "data-node": path, class: "border border-dashed border-red-500 text-red-600 p-2 text-xs" });
	const tag = escapeText(node.tag);
	const problem = problemAt(context, node, `component <${node.tag}> does not exist`);
	return { html: `<div${attributes}>Unknown component ${tag}</div>`, problems: [problem] };
}

function renderInstance(node: ElementNode, path: Path | null, scope: RenderScope, context: RenderContext, instanceRoot?: InstanceRootOverrides): RenderedHtml {
	const definition = context.components.get(node.tag);
	if (!definition) return unknownComponent(node, path, context);
	const given: Record<string, string> = {};
	for (const attribute of node.attributes) given[attribute.name] = attribute.value === true ? "true" : substituteValue(attribute.value, scope);
	const { values, problems: valueProblems } = propValues(definition, given, node, context);
	const unknownProblems = unknownPropProblems(definition, node, context);
	const instanceProblems = [...valueProblems, ...unknownProblems];
	const [root, ...rest] = definition.body;
	if (!root) return { html: "", problems: instanceProblems };
	const matchingVariantClasses = variantClasses(definition, values);
	const ownClasses = substituteAttribute(node, "class", scope);
	const classes = twMerge(...matchingVariantClasses, ownClasses, instanceRoot?.classes ?? "");
	const instanceScope: RenderScope = {
		instance: { props: values, slot: { instanceChildren: node.children, instancePath: path, scope } },
		depth: scope.depth + 1,
		enclosingGroups: scope.enclosingGroups,
	};
	const goto = stringAttribute(node, "goto");
	const hidden = hasAttribute(node, "hidden");
	const locked = hasAttribute(node, "locked");
	const rootOverrides: InstanceRootOverrides = {
		classes,
		attributes: {
			"data-node": path ?? instanceRoot?.attributes["data-node"] ?? null,
			"data-goto": goto ? gotoFrameKey(context.pageName, goto) : (instanceRoot?.attributes["data-goto"] ?? null),
			"data-note-ids": stringAttribute(node, "note-ids") ?? instanceRoot?.attributes["data-note-ids"] ?? null,
			"data-instance": definition.name,
			hidden: hidden ? "" : (instanceRoot?.attributes.hidden ?? null),
			"data-locked": locked ? "" : (instanceRoot?.attributes["data-locked"] ?? null),
		},
	};
	const renderedRoot = renderNode(root, NO_PAGE_PATH, instanceScope, context, rootOverrides);
	const renderedRest = rest.map((restNode) => renderNode(restNode, NO_PAGE_PATH, instanceScope, context));
	const body = joinRendered([renderedRoot, ...renderedRest]);
	return { html: body.html, problems: [...instanceProblems, ...body.problems] };
}

function variantCombinations(definition: ComponentDefinition): Record<string, string>[] {
	let combinations: Record<string, string>[] = [{}];
	for (const prop of definition.props) {
		if (!prop.values) continue;
		const expanded: Record<string, string>[] = [];
		for (const combination of combinations) for (const value of prop.values) expanded.push({ ...combination, [prop.name]: value });
		combinations = expanded.slice(0, MAX_VARIANT_CELLS);
	}
	return combinations;
}

function variantCellHtml(definition: ComponentDefinition, combination: Record<string, string>, context: RenderContext): string {
	const entries = Object.entries(combination);
	const label = entries.map(([name, value]) => `${name}=${value}`).join(", ");
	const attributes = entries.map(([name, value]) => ({ name, value, start: 0, end: 0 }));
	for (const prop of definition.props) {
		if (!prop.values) attributes.push({ name: prop.name, value: prop.default || prop.name, start: 0, end: 0 });
	}
	const instance: ElementNode = { ...definition.node, tag: definition.name, attributes, children: [] };
	const rendered = renderInstance(instance, NO_PAGE_PATH, ROOT_SCOPE, context);
	const escapedLabel = escapeText(label || definition.name);
	return `<div style="display:flex;flex-direction:column;gap:8px;align-items:flex-start"><div style="font:11px/1.3 ui-sans-serif,system-ui;color:#8a8f98">${escapedLabel}</div><div>${rendered.html}</div></div>`;
}

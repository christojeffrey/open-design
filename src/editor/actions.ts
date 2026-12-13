/** Editor commands shared by the keyboard, the menus, the canvas and the panels. */
import { getDefaultStore } from "jotai";
import {
	nodeClasses,
	duplicateNode,
	insertMany,
	insertNode,
	moveNode,
	nodeSource,
	removalOrder,
	removeAttribute,
	removeNode,
	replaceNode,
	setAttribute,
	setAttributes,
	setClasses,
	uniqueIds,
	unwrapNode,
	wrapNodes,
} from "../core/edit";
import { type ElementNode, type Path, ParseError, numberAttribute, stringAttribute, childPath, elements, isComponentTag, nodeAt, parentPath, parse } from "../core/parse";
import { COMPONENTS_PAGE, PAGE_SUFFIX, type Page } from "../core/project";
import { SYSTEM_PAGE } from "../core/tokens";
import { type Rect, worldRect } from "./boxes";
import { type SectionBox, bounds, layoutPage } from "./layout";
import { createPage } from "./pages";
import { edit } from "./page-edits";
import { currentPageAtom, pagesAtom, primarySelectionAtom, projectAtom, select, selectedAtom, viewAtom } from "./project.atoms";
import { editingTextAtom, playStackAtom, prompt, toast } from "./ui.atoms";

const VOID = new Set(["input", "img", "br", "hr", "Icon", "Text", "Prop", "Variant", "Slot", "Variable", "TextStyle"]);
const POSITIONED = new Set(["Frame", "Section", "Component"]);
const store = getDefaultStore();

// ── Selection helpers ───────────────────────────────────────────

export function pageNode(path: Path | null, page: Page | undefined = store.get(currentPageAtom)): ElementNode | undefined {
	return page?.designTree && path ? nodeAt(page.designTree, path) : undefined;
}

export function isPositioned(node: ElementNode | undefined): boolean {
	return !!node && POSITIONED.has(node.tag);
}

/** The selected paths without those inside another selected node. */
export function topSelection(): Path[] {
	const selected = store.get(selectedAtom);
	return selected.filter((path) => !selected.some((otherPath) => otherPath !== path && path.startsWith(`${otherPath}.`)));
}

function componentHasSlot(name: string): boolean {
	const componentDefinition = store.get(projectAtom).components.get(name);
	if (!componentDefinition) return false;
	const hasSlot = (nodes: ElementNode[]): boolean => nodes.some((node) => node.tag === "Slot" || hasSlot(elements(node.children)));
	return hasSlot(componentDefinition.body);
}

export function canHaveChildren(node: ElementNode): boolean {
	if (VOID.has(node.tag)) return false;
	if (node.tag === "Frame" || node.tag === "Section" || node.tag === "Component" || node.tag === "Collection") return true;
	if (isComponentTag(node.tag)) return componentHasSlot(node.tag);
	return true;
}

/** Where a new element goes: into the selected container, else after the selected element. */
export function insertTarget(path: Path | null = store.get(primarySelectionAtom)): { parent: Path; index: number } | null {
	const node = pageNode(path);
	if (!node || !path) return null;
	if (node.tag === "Section" || node.tag === "Component" || node.tag === "Collection") return null;
	if (canHaveChildren(node)) return { parent: path, index: elements(node.children).length };
	const parent = parentPath(path);
	if (parent === null) return null;
	return { parent, index: Number(path.split(".").pop()) + 1 };
}

/** The path a node gets after an element was inserted at `inserted`. */
function shiftAfterInsert(path: Path, inserted: Path): Path {
	const pathIndices = path.split(".").map(Number);
	const insertedIndices = inserted.split(".").map(Number);
	if (pathIndices.length < insertedIndices.length) return path;
	for (let index = 0; index < insertedIndices.length - 1; index++) if (pathIndices[index] !== insertedIndices[index]) return path;
	const depth = insertedIndices.length - 1;
	if (pathIndices[depth] >= insertedIndices[depth]) pathIndices[depth]++;
	return pathIndices.join(".");
}

// ── Edit commands ───────────────────────────────────────────────

export function deleteSelection(): void {
	const paths = topSelection();
	if (paths.length === 0) return;
	const parent = parentPath(paths[0]);
	// A removal elsewhere can shift the path of the parent, so the parent is selected only when it holds every removed node.
	const sharedParent = paths.every((path) => parentPath(path) === parent) ? parent : null;
	edit((text) => {
		let next = text;
		for (const path of removalOrder(paths)) next = removeNode(next, path);
		return { source: next, paths: [] };
	});
	if (sharedParent && pageNode(sharedParent)) select(sharedParent);
}

export function duplicateSelection(): void {
	const paths = removalOrder(topSelection());
	if (paths.length === 0) return;
	edit((text) => {
		let next = text;
		let results: Path[] = [];
		for (const selectedPath of paths) {
			const result = duplicateNode(next, selectedPath);
			next = result.source;
			results = results.map((earlierResult) => shiftAfterInsert(earlierResult, result.path));
			results.push(result.path);
		}
		return { source: next, paths: results };
	});
}

let clipboard = "";

export function copySelection(): string | null {
	const page = store.get(currentPageAtom);
	const paths = topSelection();
	if (!page || paths.length === 0) return null;
	const sorted = removalOrder(paths).reverse();
	clipboard = sorted.map((path) => nodeSource(page.text, path)).join("\n");
	navigator.clipboard?.writeText(clipboard).catch(() => {});
	toast(paths.length === 1 ? "Copied" : `Copied ${paths.length} layers`);
	return clipboard;
}

export function cutSelection(): void {
	if (copySelection()) deleteSelection();
}

/** Plain text as the text of a design element: markup characters escaped, braces dropped. */
function escapeDesignText(text: string): string {
	return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[{}]/g, "");
}

/** Pastes design markup, or plain text as a paragraph. */
export function paste(text: string = clipboard): void {
	const page = store.get(currentPageAtom);
	if (!page?.designTree || !text.trim()) return;
	let pasted = text.trim();
	let nodes: ElementNode[] = [];
	try {
		nodes = elements(parse(pasted).children);
	} catch (error) {
		if (!(error instanceof ParseError)) throw error;
	}
	if (nodes.length === 0) {
		pasted = `<p>${escapeDesignText(pasted)}</p>`;
		nodes = elements(parse(pasted).children);
	}
	const selection = store.get(primarySelectionAtom);
	const topLevel = nodes.every((node) => POSITIONED.has(node.tag));
	if (topLevel) {
		pasted = uniqueIds(pasted, new Set(page.frames.map((frame) => frame.id)));
		const onlyFrames = nodes.every((node) => node.tag === "Frame");
		const sectionPath = selection?.split(".")[0] ?? null;
		const section = pageNode(sectionPath, page);
		if (onlyFrames && section?.tag === "Section" && sectionPath !== null) {
			const right = page.frames.filter((frame) => frame.sectionPath === sectionPath).reduce((right, frame) => Math.max(right, frame.x - numberAttribute(section, "x") + frame.w), 0);
			let x = right + 80;
			nodes.forEach((node, index) => {
				pasted = setAttribute(pasted, String(index), "x", x);
				x += numberAttribute(node, "w", 1440) + 80;
			});
			edit((source) => insertMany(source, sectionPath, elements(section.children).length, pasted));
			return;
		}
		const topLevelCount = elements(page.designTree.children).length;
		edit((source) => insertMany(source, null, topLevelCount, pasted));
		return;
	}
	const target = insertTarget(selection);
	if (!target) return toast("Select a frame or a layer to paste into", "error");
	edit((source) => insertMany(source, target.parent, target.index, pasted));
}

/** Moves the selection one place earlier or later among its siblings. */
export function shiftSelection(delta: -1 | 1): void {
	const selection = store.get(primarySelectionAtom);
	const page = store.get(currentPageAtom);
	if (!selection || !page?.designTree) return;
	const parent = parentPath(selection);
	const index = Number(selection.split(".").pop());
	const siblings = parent === null ? elements(page.designTree.children) : elements(nodeAt(page.designTree, parent)?.children ?? []);
	const target = index + delta;
	if (target < 0 || target >= siblings.length) return;
	edit((text) => moveNode(text, selection, parent, delta > 0 ? target + 1 : target));
}

/** Moves positioned nodes (frames, sections, component sets) by a number of pixels. */
function nudgeSelection(dx: number, dy: number): void {
	const page = store.get(currentPageAtom);
	const origins = topSelection().flatMap((path) => {
		const node = pageNode(path, page);
		return node && isPositioned(node) ? [{ path, ...nodePosition(path, node) }] : [];
	});
	if (origins.length === 0) return;
	edit((text) => {
		let next = text;
		for (const origin of origins) next = setAttributes(next, origin.path, { x: origin.x + dx, y: origin.y + dy });
		return next;
	});
}

/** The x/y attributes of a positioned node; a component set without them has its automatic place. */
export function nodePosition(path: Path, node: ElementNode): { x: number; y: number } {
	if (node.tag === "Component" && !node.attributes.some((attribute) => attribute.name === "x")) {
		const rect = worldRect(path);
		if (rect) return { x: Math.round(rect.x), y: Math.round(rect.y) };
	}
	return { x: numberAttribute(node, "x"), y: numberAttribute(node, "y") };
}

export function arrowKey(dx: number, dy: number): void {
	const node = pageNode(store.get(primarySelectionAtom));
	if (!node) return;
	if (isPositioned(node)) nudgeSelection(dx, dy);
	else shiftSelection(dx + dy < 0 ? -1 : 1);
}

/** The top selection when each node is a layer inside a frame; else a toast and null. */
function groupableSelection(): { paths: Path[]; nodes: ElementNode[] } | null {
	const page = store.get(currentPageAtom);
	const paths = topSelection();
	if (paths.length === 0) return null;
	const nodes = paths.map((path) => pageNode(path, page)).filter((node) => node !== undefined);
	if (nodes.length !== paths.length || nodes.some((node) => POSITIONED.has(node.tag))) {
		toast("Group works on layers inside a frame", "error");
		return null;
	}
	return { paths, nodes };
}

export function groupSelection(): void {
	const selection = groupableSelection();
	if (selection) edit((text) => wrapNodes(text, selection.paths, "<div>"));
}

/** Wraps the selection in a flex column. One container that has children becomes the flex column itself. */
export function wrapSelectionInFlex(): void {
	const selection = groupableSelection();
	if (!selection) return;
	const [node] = selection.nodes;
	if (selection.paths.length === 1) {
		const classes = nodeClasses(node);
		if (canHaveChildren(node) && !isComponentTag(node.tag) && !classes.includes("flex") && elements(node.children).length > 0) {
			edit((text) => setClasses(text, selection.paths[0], ["flex", "flex-col", "gap-2", ...classes]));
			return;
		}
	}
	edit((text) => wrapNodes(text, selection.paths, '<div class="flex flex-col gap-2">'));
}

export function ungroupSelection(): void {
	const selection = store.get(primarySelectionAtom);
	const node = pageNode(selection);
	if (!node || !selection || POSITIONED.has(node.tag) || isComponentTag(node.tag) || elements(node.children).length === 0) {
		return toast("Select a group to ungroup", "error");
	}
	edit((text) => {
		const count = elements(node.children).length;
		const result = unwrapNode(text, selection);
		const parent = parentPath(selection);
		const index = Number(selection.split(".").pop());
		return { source: result.source, paths: Array.from({ length: count }, (_, offset) => childPath(parent, index + offset)) };
	});
}

export function toggleAttribute(name: "hidden" | "locked", paths = topSelection()): void {
	const page = store.get(currentPageAtom);
	if (paths.length === 0) return;
	const on = paths.every((path) => pageNode(path, page)?.attributes.some((attribute) => attribute.name === name));
	edit((text) => {
		let next = text;
		for (const path of paths) next = on ? removeAttribute(next, path, name) : setAttribute(next, path, name, true);
		return next;
	});
}

export function selectAll(): void {
	const selection = store.get(primarySelectionAtom);
	const page = store.get(currentPageAtom);
	if (!page?.designTree) return;
	const parent = selection ? parentPath(selection) : null;
	if (selection && parent !== null) {
		store.set(selectedAtom, elements(pageNode(parent, page)?.children ?? []).map((_, index) => childPath(parent, index)));
		return;
	}
	store.set(selectedAtom, page.frames.map((frame) => frame.path));
}

export function selectChildren(): void {
	const selection = store.get(primarySelectionAtom);
	const node = pageNode(selection);
	if (!node || !selection) return;
	const kids = elements(node.children).map((_, index) => childPath(selection, index));
	if (kids.length) store.set(selectedAtom, kids);
}

export function selectParent(): void {
	const selection = store.get(primarySelectionAtom);
	select(selection ? parentPath(selection) : null);
}

export function selectSibling(delta: 1 | -1): void {
	const selection = store.get(primarySelectionAtom);
	if (!selection) return;
	const parent = parentPath(selection);
	const page = store.get(currentPageAtom);
	const siblings = parent === null ? elements(page?.designTree?.children ?? []) : elements(pageNode(parent, page)?.children ?? []);
	const index = (Number(selection.split(".").pop()) + delta + siblings.length) % siblings.length;
	select(childPath(parent, index));
}

// ── Insert ──────────────────────────────────────────────────────

export const TEMPLATES = {
	rect: (width = 120, height = 80) => `<div class="h-[${height}px] w-[${width}px] rounded-md bg-muted"></div>`,
	frame: (width = 200, height = 120) => `<div class="flex h-[${height}px] w-[${width}px] flex-col gap-2 p-4"></div>`,
	text: () => `<p class="text-sm">Text</p>`,
	icon: (name = "circle") => `<Icon name="${name}" />`,
	image: (width = 240, height = 160) => `<img class="h-[${height}px] w-[${width}px] rounded-md bg-muted object-cover" src="" alt="" />`,
};

/** Inserts markup at the target. With `editText`, the canvas then edits the text of the new layer. */
export function insertMarkup(markup: string, target = insertTarget(), { editText = false } = {}): boolean {
	if (!target) {
		toast("Select a frame or a layer first", "error");
		return false;
	}
	let inserted: Path | null = null;
	const ok = edit((source) => {
		const result = insertNode(source, target.parent, target.index, markup);
		inserted = result.path;
		return result;
	});
	if (ok && editText && inserted) store.set(editingTextAtom, inserted);
	return ok;
}

export function insertComponent(name: string, target = insertTarget()): void {
	if (!store.get(projectAtom).components.has(name)) return;
	insertMarkup(componentHasSlot(name) ? `<${name}>${name}</${name}>` : `<${name} />`, target);
}

export const FRAME_PRESETS = [
	{ id: "desktop", label: "Desktop", w: 1440, h: 900 },
	{ id: "laptop", label: "MacBook Air", w: 1280, h: 832 },
	{ id: "tablet", label: "iPad mini", w: 744, h: 1133 },
	{ id: "mobile", label: "Mobile", w: 375, h: 812 },
	{ id: "iphone", label: "iPhone 16", w: 393, h: 852 },
	{ id: "android", label: "Android", w: 360, h: 800 },
	{ id: "handheld", label: "Handheld scanner", w: 360, h: 640 },
] as const;

function nextFrameId(page: Page, mobile: boolean): { id: string; suffix: number } {
	const taken = new Set(page.frames.map((frame) => frame.id));
	let suffix = 1;
	while (taken.has(`frame-${suffix}`) || taken.has(`frame-${suffix}-mobile`)) suffix++;
	return { id: mobile ? `frame-${suffix}-mobile` : `frame-${suffix}`, suffix };
}

/** The y of a new section: below the lowest section of the page. */
function belowSections(sections: SectionBox[]): number {
	return sections.length ? Math.max(...sections.map((section) => section.y + section.h)) + 160 : 0;
}

/** Adds a frame. With `at`, at that canvas point (inside the section under it); else to the right of the selected section. */
export function addFrame(size: { w: number; h: number }, at?: { x: number; y: number }): void {
	const page = store.get(currentPageAtom);
	const designTree = page?.designTree;
	if (!page || !designTree || page.name === SYSTEM_PAGE) return;
	const mobile = size.w < 600;
	const { id, suffix } = nextFrameId(page, mobile);
	const name = `${mobile ? "Mobile" : "Frame"} ${suffix}`;
	const frameText = (x: number, y: number) =>
		`<Frame id="${id}" name="${name}" x={${Math.round(x)}} y={${Math.round(y)}} w={${Math.round(size.w)}} h={${Math.round(size.h)}} class="bg-background">\n</Frame>`;
	const { sections } = layoutPage(page, store.get(projectAtom), new Map());
	const selection = store.get(primarySelectionAtom);
	const inside = at
		? sections.find((sectionBox) => at.x >= sectionBox.x && at.y >= sectionBox.y && at.x < sectionBox.x + sectionBox.w && at.y < sectionBox.y + sectionBox.h)
		: sections.find((sectionBox) => selection && (selection === sectionBox.path || selection.startsWith(`${sectionBox.path}.`)));
	const section = inside && pageNode(inside.path, page);
	if (inside && section) {
		const sx = numberAttribute(section, "x");
		const sy = numberAttribute(section, "y");
		let x: number;
		let y: number;
		if (at) {
			x = at.x - sx;
			y = at.y - sy;
		} else {
			const frames = page.frames.filter((frame) => frame.sectionPath === inside.path);
			x = frames.reduce((right, frame) => Math.max(right, frame.x - sx + frame.w + 80), 0);
			y = frames.length ? Math.min(...frames.map((frame) => frame.y - sy)) : 0;
		}
		edit((source) => insertNode(source, inside.path, elements(section.children).length, frameText(x, y)));
		return;
	}
	const topLevelCount = elements(designTree.children).length;
	if (at) {
		edit((source) => insertNode(source, null, topLevelCount, frameText(at.x, at.y)));
		return;
	}
	const text = `<Section name="Section ${page.sections.length + 1}" x={0} y={${Math.round(belowSections(sections))}}>\n\t${frameText(0, 0).replace(/\n/g, "\n\t")}\n</Section>`;
	edit((source) => insertNode(source, null, topLevelCount, text));
}

export function addSection(at?: { x: number; y: number }): void {
	const page = store.get(currentPageAtom);
	const designTree = page?.designTree;
	if (!page || !designTree || page.name === SYSTEM_PAGE) return;
	const { sections } = layoutPage(page, store.get(projectAtom), new Map());
	const point = at ?? { x: 0, y: belowSections(sections) };
	const text = `<Section name="Section ${page.sections.length + 1}" x={${Math.round(point.x)}} y={${Math.round(point.y)}}>\n</Section>`;
	const topLevelCount = elements(designTree.children).length;
	edit((source) => insertNode(source, null, topLevelCount, text));
}

// ── Components ──────────────────────────────────────────────────

/** Adds a component to the components page. With `open`, the editor shows it. */
function addToComponentsPage(markup: string, { open }: { open: boolean }): void {
	const components = store.get(pagesAtom).find((page) => page.name === COMPONENTS_PAGE);
	if (!components?.designTree) {
		createPage(COMPONENTS_PAGE, `${markup}\n`, { open });
		return;
	}
	const index = elements(components.designTree.children).length;
	edit((source) => insertNode(source, null, index, markup), COMPONENTS_PAGE);
	if (open) select(String(index), COMPONENTS_PAGE);
}

export const COMPONENT_NAME = /^[A-Z][A-Za-z0-9]*$/;

export function createComponentFromSelection(): void {
	const page = store.get(currentPageAtom);
	const project = store.get(projectAtom);
	const selection = store.get(primarySelectionAtom);
	const node = pageNode(selection, page);
	if (!page || !node || !selection || POSITIONED.has(node.tag) || node.tag === "Icon") return toast("Select one layer inside a frame", "error");
	prompt({
		title: "Create component",
		label: "Name",
		value: "",
		placeholder: "StatusCard",
		submit: "Create",
		onSubmit: (name) => {
			if (!COMPONENT_NAME.test(name)) return "Use PascalCase, like StatusCard";
			if (project.components.has(name)) return `A component ${name} exists`;
			const body = nodeSource(page.text, selection).replace(/\n/g, "\n\t");
			addToComponentsPage(`<Component name="${name}">\n\t${body}\n</Component>`, { open: false });
			edit((source) => ({ source: replaceNode(source, selection, `<${name} />`), path: selection }));
			toast(`Created ${name} in ${COMPONENTS_PAGE}${PAGE_SUFFIX}`);
			return null;
		},
	});
}

export function newComponent(): void {
	prompt({
		title: "New component",
		label: "Name",
		value: "",
		placeholder: "StatusCard",
		submit: "Create",
		onSubmit: (name) => {
			if (!COMPONENT_NAME.test(name)) return "Use PascalCase, like StatusCard";
			if (store.get(projectAtom).components.has(name)) return `A component ${name} exists`;
			addToComponentsPage(`<Component name="${name}">\n\t<div class="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm">\n\t\t<Slot />\n\t</div>\n</Component>`, { open: true });
			return null;
		},
	});
}

export function goToMainComponent(): void {
	const node = pageNode(store.get(primarySelectionAtom));
	const componentDefinition = node && store.get(projectAtom).components.get(node.tag);
	if (componentDefinition) select(componentDefinition.path, componentDefinition.page);
}

// ── Align and distribute positioned nodes ──────────────────────

export type AlignEdge = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";

function positionedSelection(): { path: Path; rect: Rect; node: ElementNode }[] {
	const page = store.get(currentPageAtom);
	return topSelection()
		.map((path) => ({ path, rect: worldRect(path), node: pageNode(path, page) }))
		.filter((index): index is { path: Path; rect: Rect; node: ElementNode } => !!index.rect && isPositioned(index.node));
}

export function alignSelection(edge: AlignEdge): void {
	const items = positionedSelection();
	const all = bounds(items.map((item) => item.rect));
	if (items.length < 2 || !all) return toast("Select 2 or more frames to align", "error");
	edit((text) => {
		let next = text;
		for (const { path, rect: otherRect, node } of items) {
			const { x, y } = nodePosition(path, node);
			const dx = edge === "left" ? all.x - otherRect.x : edge === "right" ? all.x + all.w - otherRect.x - otherRect.w : edge === "hcenter" ? all.x + all.w / 2 - otherRect.x - otherRect.w / 2 : 0;
			const dy = edge === "top" ? all.y - otherRect.y : edge === "bottom" ? all.y + all.h - otherRect.y - otherRect.h : edge === "vcenter" ? all.y + all.h / 2 - otherRect.y - otherRect.h / 2 : 0;
			next = setAttributes(next, path, { x: Math.round(x + dx), y: Math.round(y + dy) });
		}
		return next;
	});
}

export function distributeSelection(axis: "x" | "y"): void {
	const items = positionedSelection().sort((first, second) => first.rect[axis] - second.rect[axis]);
	if (items.length < 3) return toast("Select 3 or more frames to distribute", "error");
	const size = axis === "x" ? "w" : "h";
	const first = items[0].rect;
	const last = items[items.length - 1].rect;
	const total = items.reduce((sum, index) => sum + index.rect[size], 0);
	const gap = (last[axis] + last[size] - first[axis] - total) / (items.length - 1);
	edit((text) => {
		let next = text;
		let cursor = first[axis];
		for (const { path, rect, node } of items) {
			const pos = nodePosition(path, node);
			next = setAttribute(next, path, axis, Math.round(pos[axis] + cursor - rect[axis]));
			cursor += rect[size] + gap;
		}
		return next;
	});
}

// ── View ────────────────────────────────────────────────────────

function canvasRect(): DOMRect | undefined {
	return document.querySelector(".canvas")?.getBoundingClientRect();
}

export function fitView(rect: Rect | null = pageBounds()): void {
	const canvas = canvasRect();
	if (!rect || !canvas || canvas.width === 0) return;
	const pad = 80;
	const zoom = Math.min(4, Math.max(0.02, Math.min((canvas.width - pad * 2) / rect.w, (canvas.height - pad * 2) / rect.h)));
	const x = canvas.width / 2 - (rect.x + rect.w / 2) * zoom;
	const y = canvas.height / 2 - (rect.y + rect.h / 2) * zoom;
	store.set(viewAtom, { x, y, zoom });
}

export function zoomTo(zoom: number): void {
	const canvas = canvasRect();
	const view = store.get(viewAtom);
	if (!canvas || !view) return;
	const next = Math.min(64, Math.max(0.02, zoom));
	const centerX = canvas.width / 2;
	const centerY = canvas.height / 2;
	const scale = next / view.zoom;
	store.set(viewAtom, { zoom: next, x: centerX - (centerX - view.x) * scale, y: centerY - (centerY - view.y) * scale });
}

/** Moves the view so that a canvas point is in the center, at the current zoom. */
export function centerView(x: number, y: number): void {
	const canvas = canvasRect();
	if (!canvas) return;
	const zoom = store.get(viewAtom)?.zoom ?? 1;
	store.set(viewAtom, { zoom, x: canvas.width / 2 - x * zoom, y: canvas.height / 2 - y * zoom });
}

export function zoomBy(factor: number): void {
	zoomTo((store.get(viewAtom)?.zoom ?? 1) * factor);
}

function pageBounds(): Rect | null {
	const { items, sections } = layoutPage(store.get(currentPageAtom), store.get(projectAtom), new Map());
	return bounds([...items, ...sections]);
}

export function selectionBounds(): Rect | null {
	const rects = topSelection()
		.map((path) => worldRect(path))
		.filter((rect): rect is Rect => rect !== null);
	return bounds(rects);
}

export function startPlay(): void {
	const selection = store.get(primarySelectionAtom);
	const page = store.get(currentPageAtom);
	if (!page) return;
	const frame = page.frames.find((frame) => selection && (selection === frame.path || selection.startsWith(`${frame.path}.`))) ?? page.frames[0];
	if (!frame) return toast("This page has no frame to play", "error");
	store.set(playStackAtom, [`${page.name}#${frame.id}`]);
}

export function renameSelection(): void {
	const selection = store.get(primarySelectionAtom);
	const node = pageNode(selection);
	if (!node || !selection) return;
	prompt({
		title: `Rename ${isPositioned(node) ? node.tag.toLowerCase() : "layer"}`,
		label: "Name",
		value: stringAttribute(node, "name") ?? "",
		submit: "Rename",
		onSubmit: (name) => {
			edit((text) => (name ? setAttribute(text, selection, "name", name) : removeAttribute(text, selection, "name")));
			return null;
		},
	});
}

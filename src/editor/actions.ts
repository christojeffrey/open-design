/** Editor commands shared by the keyboard, the menus, the canvas and the panels. */
import {
	classesOf,
	duplicateNode,
	insertMany,
	insertNode,
	moveNode,
	nodeSource,
	removalOrder,
	removeAttr,
	removeNode,
	replaceNode,
	setAttr,
	setAttrs,
	setClasses,
	uniqueIds,
	unwrapNode,
	wrapNodes,
} from "../core/edit";
import { type ElementNode, type Path, ParseError, attrNumber, attrString, childPath, elements, isComponentTag, nodeAt, parentPath, parse } from "../core/parse";
import { PAGE_SUFFIX, type Page } from "../core/project";
import { SYSTEM_PAGE } from "../core/tokens";
import { type Rect, worldRect } from "./boxes";
import { bounds, layoutPage } from "./layout";
import { type Tool, confirm, currentPage, edit, externalPageChange, getState, prompt, select, selectMany, setState, toast } from "./store";

export const COMPONENTS_PAGE = "components";

/** The pages that hold the design system. They are not renamed, duplicated or deleted from the editor. */
export function isLibraryPage(name: string): boolean {
	return name === SYSTEM_PAGE || name === COMPONENTS_PAGE;
}
const VOID = new Set(["input", "img", "br", "hr", "Icon", "Text", "Prop", "Variant", "Slot", "Variable", "TextStyle"]);
const POSITIONED = new Set(["Frame", "Section", "Component"]);

// ── Selection helpers ───────────────────────────────────────────

export function nodeOf(path: Path | null, page: Page | undefined = currentPage()): ElementNode | undefined {
	return page?.doc && path ? nodeAt(page.doc, path) : undefined;
}

export function isPositioned(node: ElementNode | undefined): boolean {
	return !!node && POSITIONED.has(node.tag);
}

/** The selected paths without those inside another selected node. */
export function topSelection(): Path[] {
	const { selected } = getState();
	return selected.filter((p) => !selected.some((q) => q !== p && p.startsWith(`${q}.`)));
}

export function componentHasSlot(name: string): boolean {
	const def = getState().project.components.get(name);
	if (!def) return false;
	const has = (nodes: ElementNode[]): boolean => nodes.some((n) => n.tag === "Slot" || has(elements(n.children)));
	return has(def.body);
}

export function canHaveChildren(node: ElementNode): boolean {
	if (VOID.has(node.tag)) return false;
	if (node.tag === "Frame" || node.tag === "Section" || node.tag === "Component" || node.tag === "Collection") return true;
	if (isComponentTag(node.tag)) return componentHasSlot(node.tag);
	return true;
}

/** Where a new element goes: into the selected container, else after the selected element. */
export function insertTarget(path: Path | null = getState().selection): { parent: Path; index: number } | null {
	const node = nodeOf(path);
	if (!node || !path) return null;
	if (node.tag === "Section" || node.tag === "Component" || node.tag === "Collection") return null;
	if (canHaveChildren(node)) return { parent: path, index: elements(node.children).length };
	const parent = parentPath(path);
	if (parent === null) return null;
	return { parent, index: Number(path.split(".").pop()) + 1 };
}

/** The path a node gets after an element was inserted at `inserted`. */
function shiftAfterInsert(path: Path, inserted: Path): Path {
	const a = path.split(".").map(Number);
	const b = inserted.split(".").map(Number);
	if (a.length < b.length) return path;
	for (let i = 0; i < b.length - 1; i++) if (a[i] !== b[i]) return path;
	const depth = b.length - 1;
	if (a[depth] >= b[depth]) a[depth]++;
	return a.join(".");
}

// ── Edit commands ───────────────────────────────────────────────

export function deleteSelection(): void {
	const paths = topSelection();
	if (paths.length === 0) return;
	const parent = parentPath(paths[0]);
	edit((text) => {
		let next = text;
		for (const p of removalOrder(paths)) next = removeNode(next, p);
		return { source: next, paths: [] };
	});
	if (parent && nodeOf(parent)) select(parent);
}

export function duplicateSelection(): void {
	const paths = removalOrder(topSelection());
	if (paths.length === 0) return;
	edit((text) => {
		let next = text;
		let results: Path[] = [];
		for (const p of paths) {
			const r = duplicateNode(next, p);
			next = r.source;
			results = results.map((q) => shiftAfterInsert(q, r.path));
			results.push(r.path);
		}
		return { source: next, paths: results };
	});
}

let clipboard = "";

export function copySelection(): string | null {
	const page = currentPage();
	const paths = topSelection();
	if (!page || paths.length === 0) return null;
	const sorted = removalOrder(paths).reverse();
	clipboard = sorted.map((p) => nodeSource(page.text, p)).join("\n");
	navigator.clipboard?.writeText(clipboard).catch(() => {});
	toast(paths.length === 1 ? "Copied" : `Copied ${paths.length} layers`);
	return clipboard;
}

export function cutSelection(): void {
	if (copySelection()) deleteSelection();
}

function escapeText(text: string): string {
	return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[{}]/g, "");
}

/** Pastes design markup, or plain text as a paragraph. */
export function paste(text: string = clipboard): void {
	const page = currentPage();
	if (!page?.doc || !text.trim()) return;
	let pasted = text.trim();
	let nodes: ElementNode[] = [];
	try {
		nodes = elements(parse(pasted).children);
	} catch (error) {
		if (!(error instanceof ParseError)) throw error;
	}
	if (nodes.length === 0) {
		pasted = `<p>${escapeText(pasted)}</p>`;
		nodes = elements(parse(pasted).children);
	}
	const { selection } = getState();
	const topLevel = nodes.every((n) => POSITIONED.has(n.tag));
	if (topLevel) {
		pasted = uniqueIds(pasted, new Set(page.frames.map((f) => f.id)));
		const onlyFrames = nodes.every((n) => n.tag === "Frame");
		const sectionPath = selection?.split(".")[0] ?? null;
		const section = nodeOf(sectionPath, page);
		if (onlyFrames && section?.tag === "Section" && sectionPath !== null) {
			const right = page.frames.filter((f) => f.sectionPath === sectionPath).reduce((m, f) => Math.max(m, f.x - attrNumber(section, "x") + f.w), 0);
			let x = right + 80;
			nodes.forEach((n, i) => {
				pasted = setAttr(pasted, String(i), "x", x);
				x += attrNumber(n, "w", 1440) + 80;
			});
			edit((source) => insertMany(source, sectionPath, elements(section.children).length, pasted));
			return;
		}
		edit((source) => insertMany(source, null, elements(page.doc!.children).length, pasted));
		return;
	}
	const target = insertTarget(selection);
	if (!target) return toast("Select a frame or a layer to paste into", "error");
	edit((source) => insertMany(source, target.parent, target.index, pasted));
}

/** Moves the selection one place earlier or later among its siblings. */
export function shiftSelection(delta: -1 | 1): void {
	const { selection } = getState();
	const page = currentPage();
	if (!selection || !page?.doc) return;
	const parent = parentPath(selection);
	const index = Number(selection.split(".").pop());
	const siblings = parent === null ? elements(page.doc.children) : elements(nodeAt(page.doc, parent)?.children ?? []);
	const target = index + delta;
	if (target < 0 || target >= siblings.length) return;
	edit((text) => moveNode(text, selection, parent, delta > 0 ? target + 1 : target));
}

/** Moves positioned nodes (frames, sections, component sets) by a number of pixels. */
export function nudgeSelection(dx: number, dy: number): void {
	const page = currentPage();
	const paths = topSelection().filter((p) => isPositioned(nodeOf(p, page)));
	if (paths.length === 0) return;
	edit((text) => {
		let next = text;
		for (const p of paths) {
			const origin = positionOf(p, nodeOf(p, page)!);
			next = setAttrs(next, p, { x: origin.x + dx, y: origin.y + dy });
		}
		return next;
	});
}

/** The x/y attributes of a positioned node; a component set without them has its automatic place. */
export function positionOf(path: Path, node: ElementNode): { x: number; y: number } {
	if (node.tag === "Component" && !node.attrs.some((a) => a.name === "x")) {
		const r = worldRect(path);
		if (r) return { x: Math.round(r.x), y: Math.round(r.y) };
	}
	return { x: attrNumber(node, "x"), y: attrNumber(node, "y") };
}

export function arrowKey(dx: number, dy: number): void {
	const node = nodeOf(getState().selection);
	if (!node) return;
	if (isPositioned(node)) nudgeSelection(dx, dy);
	else shiftSelection(dx + dy < 0 ? -1 : 1);
}

export function groupSelection(auto: boolean): void {
	const page = currentPage();
	const paths = topSelection();
	if (paths.length === 0) return;
	const nodes = paths.map((p) => nodeOf(p, page));
	if (nodes.some((n) => !n || POSITIONED.has(n.tag))) return toast("Group works on layers inside a frame", "error");
	// "Wrap in flex" on one container that has children makes the container itself flex.
	if (auto && paths.length === 1) {
		const node = nodes[0]!;
		const classes = classesOf(node);
		if (canHaveChildren(node) && !isComponentTag(node.tag) && !classes.includes("flex") && elements(node.children).length > 0) {
			edit((text) => setClasses(text, paths[0], ["flex", "flex-col", "gap-2", ...classes]));
			return;
		}
	}
	const open = auto ? '<div class="flex flex-col gap-2">' : "<div>";
	edit((text) => wrapNodes(text, paths, open));
}

export function ungroupSelection(): void {
	const { selection } = getState();
	const node = nodeOf(selection);
	if (!node || !selection || POSITIONED.has(node.tag) || isComponentTag(node.tag) || elements(node.children).length === 0) {
		return toast("Select a group to ungroup", "error");
	}
	edit((text) => {
		const count = elements(node.children).length;
		const r = unwrapNode(text, selection);
		const parent = parentPath(selection);
		const index = Number(selection.split(".").pop());
		return { source: r.source, paths: Array.from({ length: count }, (_, i) => childPath(parent, index + i)) };
	});
}

export function toggleAttr(name: "hidden" | "locked", paths = topSelection()): void {
	const page = currentPage();
	if (paths.length === 0) return;
	const on = paths.every((p) => nodeOf(p, page)?.attrs.some((a) => a.name === name));
	edit((text) => {
		let next = text;
		for (const p of paths) next = on ? removeAttr(next, p, name) : setAttr(next, p, name, true);
		return next;
	});
}

export function selectAll(): void {
	const { selection } = getState();
	const page = currentPage();
	if (!page?.doc) return;
	const parent = selection ? parentPath(selection) : null;
	if (selection && parent !== null) {
		selectMany(elements(nodeOf(parent, page)?.children ?? []).map((_, i) => childPath(parent, i)));
		return;
	}
	selectMany(page.frames.map((f) => f.path));
}

export function selectChildren(): void {
	const { selection } = getState();
	const node = nodeOf(selection);
	if (!node || !selection) return;
	const kids = elements(node.children).map((_, i) => childPath(selection, i));
	if (kids.length) selectMany(kids);
}

export function selectParent(): void {
	const { selection } = getState();
	select(selection ? parentPath(selection) : null);
}

export function selectSibling(delta: 1 | -1): void {
	const { selection } = getState();
	if (!selection) return;
	const parent = parentPath(selection);
	const page = currentPage();
	const siblings = parent === null ? elements(page?.doc?.children ?? []) : elements(nodeOf(parent, page)?.children ?? []);
	const index = (Number(selection.split(".").pop()) + delta + siblings.length) % siblings.length;
	select(childPath(parent, index));
}

// ── Insert ──────────────────────────────────────────────────────

export const TEMPLATES = {
	rect: (w = 120, h = 80) => `<div class="h-[${h}px] w-[${w}px] rounded-md bg-muted"></div>`,
	frame: (w = 200, h = 120) => `<div class="flex h-[${h}px] w-[${w}px] flex-col gap-2 p-4"></div>`,
	text: () => `<p class="text-sm">Text</p>`,
	icon: (name = "circle") => `<Icon name="${name}" />`,
	image: (w = 240, h = 160) => `<img class="h-[${h}px] w-[${w}px] rounded-md bg-muted object-cover" src="" alt="" />`,
};

export function insertMarkup(markup: string, target = insertTarget(), editText = false): boolean {
	if (!target) {
		toast("Select a frame or a layer first", "error");
		return false;
	}
	let inserted: Path | null = null;
	const ok = edit((source) => {
		const r = insertNode(source, target.parent, target.index, markup);
		inserted = r.path;
		return r;
	});
	if (ok && editText && inserted) setState({ editingText: inserted });
	return ok;
}

export function insertComponent(name: string, target = insertTarget()): void {
	if (!getState().project.components.has(name)) return;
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

function nextFrameId(page: Page, mobile: boolean): { id: string; n: number } {
	const taken = new Set(page.frames.map((f) => f.id));
	let n = 1;
	while (taken.has(`frame-${n}`) || taken.has(`frame-${n}-mobile`)) n++;
	return { id: mobile ? `frame-${n}-mobile` : `frame-${n}`, n };
}

/** Adds a frame. With `at`, at that canvas point (inside the section under it); else to the right of the selected section. */
export function addFrame(size: { w: number; h: number }, at?: { x: number; y: number }): void {
	const page = currentPage();
	if (!page?.doc || page.name === SYSTEM_PAGE) return;
	const mobile = size.w < 600;
	const { id, n } = nextFrameId(page, mobile);
	const name = `${mobile ? "Mobile" : "Frame"} ${n}`;
	const frameText = (x: number, y: number) =>
		`<Frame id="${id}" name="${name}" x={${Math.round(x)}} y={${Math.round(y)}} w={${Math.round(size.w)}} h={${Math.round(size.h)}} class="bg-background">\n</Frame>`;
	const { sections } = layoutPage(page, getState().project, new Map());
	const { selection } = getState();
	const inside = at
		? sections.find((s) => at.x >= s.x && at.y >= s.y && at.x < s.x + s.w && at.y < s.y + s.h)
		: sections.find((s) => selection && (selection === s.path || selection.startsWith(`${s.path}.`)));
	if (inside) {
		const section = nodeOf(inside.path, page)!;
		const sx = attrNumber(section, "x");
		const sy = attrNumber(section, "y");
		let x: number;
		let y: number;
		if (at) {
			x = at.x - sx;
			y = at.y - sy;
		} else {
			const frames = page.frames.filter((f) => f.sectionPath === inside.path);
			x = frames.reduce((m, f) => Math.max(m, f.x - sx + f.w + 80), 0);
			y = frames.length ? Math.min(...frames.map((f) => f.y - sy)) : 0;
		}
		edit((source) => insertNode(source, inside.path, elements(section.children).length, frameText(x, y)));
		return;
	}
	if (at) {
		edit((source) => insertNode(source, null, elements(page.doc!.children).length, frameText(at.x, at.y)));
		return;
	}
	const bottom = sections.length ? Math.max(...sections.map((s) => s.y + s.h)) + 160 : 0;
	const text = `<Section name="Section ${page.sections.length + 1}" x={0} y={${Math.round(bottom)}}>\n\t${frameText(0, 0).replace(/\n/g, "\n\t")}\n</Section>`;
	edit((source) => insertNode(source, null, elements(page.doc!.children).length, text));
}

export function addSection(at?: { x: number; y: number }): void {
	const page = currentPage();
	if (!page?.doc || page.name === SYSTEM_PAGE) return;
	const { sections } = layoutPage(page, getState().project, new Map());
	const point = at ?? { x: 0, y: sections.length ? Math.max(...sections.map((s) => s.y + s.h)) + 160 : 0 };
	const text = `<Section name="Section ${page.sections.length + 1}" x={${Math.round(point.x)}} y={${Math.round(point.y)}}>\n</Section>`;
	edit((source) => insertNode(source, null, elements(page.doc!.children).length, text));
}

// ── Components ──────────────────────────────────────────────────

function addToComponentsPage(markup: string, open: boolean): void {
	const components = getState().pages.find((p) => p.name === COMPONENTS_PAGE);
	if (!components?.doc) {
		createPage(COMPONENTS_PAGE, `${markup}\n`, open);
		return;
	}
	const index = elements(components.doc.children).length;
	edit((source) => insertNode(source, null, index, markup), COMPONENTS_PAGE);
	if (open) select(String(index), COMPONENTS_PAGE);
}

const COMPONENT_NAME = /^[A-Z][A-Za-z0-9]*$/;

export function createComponentFromSelection(): void {
	const page = currentPage();
	const { selection, project } = getState();
	const node = nodeOf(selection, page);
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
			addToComponentsPage(`<Component name="${name}">\n\t${body}\n</Component>`, false);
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
			if (getState().project.components.has(name)) return `A component ${name} exists`;
			addToComponentsPage(`<Component name="${name}">\n\t<div class="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm">\n\t\t<Slot />\n\t</div>\n</Component>`, true);
			return null;
		},
	});
}

export function goToMainComponent(): void {
	const node = nodeOf(getState().selection);
	const def = node && getState().project.components.get(node.tag);
	if (def) select(def.path, def.page);
}

// ── Pages ───────────────────────────────────────────────────────

const NEW_PAGE = `<Section name="Main" x={0} y={0}>\n\t<Frame id="main" name="Main" x={0} y={0} w={1440} h={900} class="bg-background">\n\t</Frame>\n</Section>\n`;

export async function createPage(name: string, text = NEW_PAGE, open = true): Promise<void> {
	const response = await fetch(`/api/page/${name}`, { method: "PUT", body: text });
	if (!response.ok) return toast(`Cannot create ${name}: ${response.status}`, "error");
	externalPageChange(name, text);
	if (open) select(null, name);
}

const PAGE_NAME = /^[\w-]+$/;

export function newPage(): void {
	prompt({
		title: "New page",
		label: "File name",
		value: "",
		placeholder: "stock-count",
		submit: "Create page",
		onSubmit: (name) => {
			if (!PAGE_NAME.test(name)) return "Use letters, digits, - and _";
			if (getState().pages.some((p) => p.name === name)) return `A page ${name} exists`;
			createPage(name);
			return null;
		},
	});
}

export function renamePage(name: string): void {
	prompt({
		title: "Rename page",
		label: "File name",
		value: name,
		submit: "Rename",
		onSubmit: (to) => {
			if (to === name) return null;
			if (!PAGE_NAME.test(to)) return "Use letters, digits, - and _";
			if (getState().pages.some((p) => p.name === to)) return `A page ${to} exists`;
			fetch(`/api/page/${name}/rename`, { method: "POST", body: JSON.stringify({ to }) }).then(async (r) => {
				if (!r.ok) return toast(await r.text(), "error");
				const text = getState().pages.find((p) => p.name === name)?.text ?? "";
				externalPageChange(to, text);
				externalPageChange(name, null);
				select(null, to);
			});
			return null;
		},
	});
}

export function duplicatePage(name: string): void {
	const page = getState().pages.find((p) => p.name === name);
	if (!page) return;
	let n = 2;
	while (getState().pages.some((p) => p.name === `${name}-${n}`)) n++;
	createPage(`${name}-${n}`, page.text);
}

export function deletePage(name: string): void {
	const page = getState().pages.find((p) => p.name === name);
	confirm({
		title: `Delete ${name}?`,
		message: `This deletes ${name}${PAGE_SUFFIX} and its ${page?.frames.length ?? 0} frames from the folder. Only git or the vault history can bring it back.`,
		submit: "Delete page",
		danger: true,
		onSubmit: () => {
			fetch(`/api/page/${name}/delete`, { method: "POST" }).then(async (r) => {
				if (!r.ok) return toast(await r.text(), "error");
				externalPageChange(name, null);
			});
		},
	});
}

// ── Align and distribute positioned nodes ──────────────────────

export type AlignEdge = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";

function positionedSelection(): { path: Path; rect: Rect; node: ElementNode }[] {
	const page = currentPage();
	return topSelection()
		.map((path) => ({ path, rect: worldRect(path), node: nodeOf(path, page) }))
		.filter((i): i is { path: Path; rect: Rect; node: ElementNode } => !!i.rect && isPositioned(i.node));
}

export function alignSelection(edge: AlignEdge): void {
	const items = positionedSelection();
	if (items.length < 2) return toast("Select 2 or more frames to align", "error");
	const all = bounds(items.map((i) => i.rect))!;
	edit((text) => {
		let next = text;
		for (const { path, rect: r, node } of items) {
			const { x, y } = positionOf(path, node);
			const dx = edge === "left" ? all.x - r.x : edge === "right" ? all.x + all.w - r.x - r.w : edge === "hcenter" ? all.x + all.w / 2 - r.x - r.w / 2 : 0;
			const dy = edge === "top" ? all.y - r.y : edge === "bottom" ? all.y + all.h - r.y - r.h : edge === "vcenter" ? all.y + all.h / 2 - r.y - r.h / 2 : 0;
			next = setAttrs(next, path, { x: Math.round(x + dx), y: Math.round(y + dy) });
		}
		return next;
	});
}

export function distributeSelection(axis: "x" | "y"): void {
	const items = positionedSelection().sort((a, b) => a.rect[axis] - b.rect[axis]);
	if (items.length < 3) return toast("Select 3 or more frames to distribute", "error");
	const size = axis === "x" ? "w" : "h";
	const first = items[0].rect;
	const last = items[items.length - 1].rect;
	const total = items.reduce((s, i) => s + i.rect[size], 0);
	const gap = (last[axis] + last[size] - first[axis] - total) / (items.length - 1);
	edit((text) => {
		let next = text;
		let cursor = first[axis];
		for (const { path, rect, node } of items) {
			const pos = positionOf(path, node);
			next = setAttr(next, path, axis, Math.round(pos[axis] + cursor - rect[axis]));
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
	const s = getState();
	setState({ views: { ...s.views, [s.page]: { x, y, zoom } } });
}

export function zoomTo(zoom: number): void {
	const canvas = canvasRect();
	const s = getState();
	const cur = s.views[s.page];
	if (!canvas || !cur) return;
	const next = Math.min(64, Math.max(0.02, zoom));
	const cx = canvas.width / 2;
	const cy = canvas.height / 2;
	const k = next / cur.zoom;
	setState({ views: { ...s.views, [s.page]: { zoom: next, x: cx - (cx - cur.x) * k, y: cy - (cy - cur.y) * k } } });
}

/** Moves the view so that a canvas point is in the center, at the current zoom. */
export function centerView(x: number, y: number): void {
	const canvas = canvasRect();
	const s = getState();
	if (!canvas) return;
	const zoom = s.views[s.page]?.zoom ?? 1;
	setState({ views: { ...s.views, [s.page]: { zoom, x: canvas.width / 2 - x * zoom, y: canvas.height / 2 - y * zoom } } });
}

export function zoomBy(factor: number): void {
	const s = getState();
	zoomTo((s.views[s.page]?.zoom ?? 1) * factor);
}

export function pageBounds(): Rect | null {
	const s = getState();
	const { items, sections } = layoutPage(currentPage(), s.project, new Map());
	return bounds([...items, ...sections]);
}

export function selectionBounds(): Rect | null {
	const rects = topSelection()
		.map((p) => worldRect(p))
		.filter((r): r is Rect => r !== null);
	return bounds(rects);
}

export function setTool(tool: Tool): void {
	setState({ tool, menu: null });
}

export function startPlay(): void {
	const s = getState();
	const page = currentPage();
	if (!page) return;
	const frame = page.frames.find((f) => s.selection && (s.selection === f.path || s.selection.startsWith(`${f.path}.`))) ?? page.frames[0];
	if (!frame) return toast("This page has no frame to play", "error");
	setState({ play: { stack: [`${page.name}#${frame.id}`] } });
}

export function renameSelection(): void {
	const { selection } = getState();
	const node = nodeOf(selection);
	if (!node || !selection) return;
	prompt({
		title: `Rename ${isPositioned(node) ? node.tag.toLowerCase() : "layer"}`,
		label: "Name",
		value: attrString(node, "name") ?? "",
		submit: "Rename",
		onSubmit: (name) => {
			edit((text) => (name ? setAttr(text, selection, "name", name) : removeAttr(text, selection, "name")));
			return null;
		},
	});
}

import { getDefaultStore } from "jotai";
import { insertNode } from "../core/edit";
import { FRAME_GAP, MOBILE_BREAKPOINT_WIDTH, mobileFrameId, framesRightEdge } from "../core/frames";
import type { Point, Size } from "../core/geometry";
import { type ElementNode, type InsertTarget, type Path, numberAttribute, elements, parentPath, isWithin, childIndex, DOCUMENT_ROOT } from "../core/parse";
import type { Page } from "../core/project";
import { canHaveChildren, componentHasSlot } from "../core/render";
import { SYSTEM_PAGE } from "../core/tokens";
import { firstFreeSuffix } from "../core/utils";
import { nodeAtPath } from "./actions";
import { containsPoint } from "./boxes";
import { layoutPage } from "./layout";
import type { SectionBox } from "./layout.types";
import { edit } from "./page-edits";
import { currentPageAtom, primarySelectionAtom, projectAtom } from "./project.atoms";
import { newLayerTextEditAtom, toast } from "./ui.atoms";

const store = getDefaultStore();

export const TEMPLATES = {
	rect: (width = 120, height = 80) => `<div class="h-[${height}px] w-[${width}px] rounded-md bg-muted"></div>`,
	frame: (width = 200, height = 120) => `<div class="flex h-[${height}px] w-[${width}px] flex-col gap-2 p-4"></div>`,
	text: () => `<p class="text-sm">Text</p>`,
	icon: (name = "circle") => `<Icon name="${name}" />`,
	image: (width = 240, height = 160) => `<img class="h-[${height}px] w-[${width}px] rounded-md bg-muted object-cover" src="" alt="" />`,
};

export const DESKTOP_PRESET = { id: "desktop", label: "Desktop", w: 1440, h: 900 } as const;
export const MOBILE_PRESET = { id: "mobile", label: "Mobile", w: 375, h: 812 } as const;

export const FRAME_PRESETS = [
	DESKTOP_PRESET,
	{ id: "laptop", label: "MacBook Air", w: 1280, h: 832 },
	{ id: "tablet", label: "iPad mini", w: 744, h: 1133 },
	MOBILE_PRESET,
	{ id: "iphone", label: "iPhone 16", w: 393, h: 852 },
	{ id: "android", label: "Android", w: 360, h: 800 },
	{ id: "handheld", label: "Handheld scanner", w: 360, h: 640 },
] as const;

/** Where a new element goes: into the selected container, else after the selected element. */
export function insertTarget(path: Path | null = store.get(primarySelectionAtom)): InsertTarget | null {
	const node = nodeAtPath(path);
	if (!node || !path) return null;
	if (node.tag === "Section" || node.tag === "Component" || node.tag === "Collection") return null;
	const { components } = store.get(projectAtom);
	if (canHaveChildren(node, components)) return { parent: path, index: elements(node.children).length };
	const parent = parentPath(path);
	if (parent === null) return null;
	return { parent, index: childIndex(path) + 1 };
}

export function canInsertIntoSelection(selectedPaths: Path[]): boolean {
	return selectedPaths.length === 1 && insertTarget() !== null;
}

/** With `editText`, the canvas then edits the text of the new layer. */
export function insertMarkup(markup: string, target = insertTarget(), { editText = false } = {}): boolean {
	if (!target) {
		toast("Select a frame or a layer first", "error");
		return false;
	}
	let inserted: Path | null = null;
	const isInserted = edit((text) => {
		const insertion = insertNode(text, target.parent, target.index, markup);
		inserted = insertion.path;
		return insertion;
	});
	if (isInserted && editText && inserted) store.set(newLayerTextEditAtom, inserted);
	return isInserted;
}

export function insertComponent(componentName: string, target = insertTarget()): void {
	const { components } = store.get(projectAtom);
	if (!components.has(componentName)) return;
	const markup = componentHasSlot(componentName, components) ? `<${componentName}>${componentName}</${componentName}>` : `<${componentName} />`;
	insertMarkup(markup, target);
}

/** With `at`, the frame goes to that canvas point. Without `at` or a selected section, the frame goes into a new section. */
export function addFrame(size: Size, at?: Point): void {
	const page = editableFeaturePage();
	if (!page) return;
	const isMobile = size.w < MOBILE_BREAKPOINT_WIDTH;
	const { id, suffix } = nextFrameId(page, isMobile);
	const name = `${isMobile ? "Mobile" : "Frame"} ${suffix}`;
	const frameAt = (point: Point) => frameMarkupAt(id, name, point, size);
	const project = store.get(projectAtom);
	const { sections } = layoutPage(page, project);
	const sectionBox = sectionForNewFrame(sections, at);
	const sectionNode = sectionBox && nodeAtPath(sectionBox.path, page);
	if (sectionBox && sectionNode) return addFrameInSection(page, sectionBox.path, sectionNode, at, frameAt);
	if (at) {
		const markup = frameAt(at);
		return appendToPage(page, markup);
	}
	const newFrameMarkup = frameAt({ x: 0, y: 0 });
	const sectionY = yBelowSections(sections);
	const sectionMarkup = newSectionMarkup(page, { x: 0, y: sectionY }, newFrameMarkup);
	appendToPage(page, sectionMarkup);
}

export function addSection(at?: Point): void {
	const page = editableFeaturePage();
	if (!page) return;
	const project = store.get(projectAtom);
	const { sections } = layoutPage(page, project);
	const point = at ?? { x: 0, y: yBelowSections(sections) };
	const sectionMarkup = newSectionMarkup(page, point);
	appendToPage(page, sectionMarkup);
}

function editableFeaturePage(): Page | null {
	const page = store.get(currentPageAtom);
	if (!page?.designTree || page.name === SYSTEM_PAGE) return null;
	return page;
}

function nextFrameId(page: Page, isMobile: boolean): { id: string; suffix: number } {
	const frameIds = page.frames.map((frame) => frame.id);
	const takenIds = new Set(frameIds);
	const suffix = firstFreeSuffix(1, (candidate) => {
		const frameId = `frame-${candidate}`;
		const mobileId = mobileFrameId(frameId);
		return takenIds.has(frameId) || takenIds.has(mobileId);
	});
	const frameId = `frame-${suffix}`;
	return { id: isMobile ? mobileFrameId(frameId) : frameId, suffix };
}

function sectionForNewFrame(sections: SectionBox[], at: Point | undefined): SectionBox | undefined {
	if (at) return sections.find((sectionBox) => containsPoint(sectionBox, at));
	const selection = store.get(primarySelectionAtom);
	return sections.find((sectionBox) => selection && isWithin(selection, sectionBox.path));
}

/** Without `at`, the frame goes to the right of the frames of the section. */
function addFrameInSection(page: Page, sectionPath: Path, sectionNode: ElementNode, at: Point | undefined, frameAt: (point: Point) => string): void {
	const sectionX = numberAttribute(sectionNode, "x");
	const sectionY = numberAttribute(sectionNode, "y");
	let point: Point;
	if (at) {
		point = { x: at.x - sectionX, y: at.y - sectionY };
	} else {
		const sectionFrames = page.frames.filter((frame) => frame.sectionPath === sectionPath);
		const framesRight = framesRightEdge(sectionFrames, sectionX);
		const x = Math.max(0, framesRight + FRAME_GAP);
		const frameTops = sectionFrames.map((frame) => frame.y - sectionY);
		const y = frameTops.length ? Math.min(...frameTops) : 0;
		point = { x, y };
	}
	const childCount = elements(sectionNode.children).length;
	const markup = frameAt(point);
	edit((text) => insertNode(text, sectionPath, childCount, markup));
}

function appendToPage(page: Page, markup: string): void {
	const topLevelCount = elements(page.designTree?.children ?? []).length;
	edit((text) => insertNode(text, DOCUMENT_ROOT, topLevelCount, markup));
}

function frameMarkupAt(id: string, name: string, point: Point, size: Size): string {
	const x = Math.round(point.x);
	const y = Math.round(point.y);
	const w = Math.round(size.w);
	const h = Math.round(size.h);
	return `<Frame id="${id}" name="${name}" x={${x}} y={${y}} w={${w}} h={${h}} class="bg-background">\n</Frame>`;
}

function newSectionMarkup(page: Page, point: Point, content?: string): string {
	const x = Math.round(point.x);
	const y = Math.round(point.y);
	const indentedContent = content ? `\t${content.replace(/\n/g, "\n\t")}\n` : "";
	return `<Section name="Section ${page.sections.length + 1}" x={${x}} y={${y}}>\n${indentedContent}</Section>`;
}

function yBelowSections(sections: SectionBox[]): number {
	const sectionBottoms = sections.map((section) => section.y + section.h);
	return sections.length ? Math.max(...sectionBottoms) + 160 : 0;
}

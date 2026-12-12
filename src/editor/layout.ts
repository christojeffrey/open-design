/** The canvas layout of one page: its sections, frames and component sets. */
import { numberAttribute, stringAttribute, elements } from "../core/parse";
import { type Page, type Project, componentsSource, renderComponentHtml, renderFrameHtml } from "../core/project";
import type { FrameInfo } from "../core/render";
import { SYSTEM_PAGE, renderCollectionBoard, renderTextStylesBoard } from "../core/tokens";
import type { Rect } from "./boxes";

export type Item = Rect & {
	root: string;
	kind: "frame" | "component" | "board";
	/** Other top-level nodes drawn in this box: the text styles of the system page. */
	members?: string[];
	label: string;
	sub: string;
	/** Rendering a frame of a large page takes long, so the canvas calls this only for the frames that it shows. */
	renderHtml: () => string;
	/** Frame position is set by attributes; a component set without x/y is placed automatically. */
	autoSize: boolean;
};

export type SectionBox = Rect & { path: string; name: string };

const SECTION_PAD = 120;
const COMPONENT_GAP = 96;

export function layoutPage(page: Page | undefined, project: Project, sizes: Map<string, { w: number; h: number }>): { items: Item[]; sections: SectionBox[] } {
	if (!page?.designTree) return { items: [], sections: [] };
	if (page.name === SYSTEM_PAGE) return { items: systemBoards(project, sizes), sections: [] };
	const items: Item[] = page.frames.map((frame) => ({
		root: frame.path,
		kind: "frame",
		x: frame.x,
		y: frame.y,
		w: frame.w,
		h: frame.h,
		label: frame.name,
		sub: `#${frame.id}`,
		renderHtml: () => cachedFrameHtml(project, page.text, frame),
		autoSize: false,
	}));

	const right = items.reduce((max, item) => Math.max(max, item.x + item.w), Number.NEGATIVE_INFINITY);
	let cursorY = 0;
	const startX = Number.isFinite(right) ? right + 240 : 0;
	elements(page.designTree.children).forEach((node, index) => {
		if (node.tag !== "Component") return;
		const name = stringAttribute(node, "name") ?? "";
		const root = String(index);
		const size = sizes.get(root) ?? { w: 320, h: 120 };
		const hasPosition = node.attributes.some((attribute) => attribute.name === "x");
		const x = hasPosition ? numberAttribute(node, "x") : startX;
		const y = hasPosition ? numberAttribute(node, "y") : cursorY;
		if (!hasPosition) cursorY += size.h + COMPONENT_GAP;
		const componentDefinition = project.components.get(name);
		items.push({
			root,
			kind: "component",
			x,
			y,
			w: size.w,
			h: size.h,
			label: name,
			sub: componentDefinition ? componentDefinition.props.filter((prop) => prop.values).map((prop) => prop.name).join(" · ") : "",
			renderHtml: () => renderComponentHtml(project, name),
			autoSize: true,
		});
	});

	const sections: SectionBox[] = page.sections.map((section) => {
		const framesBounds = bounds(items.filter((item) => item.root.startsWith(`${section.path}.`)));
		if (!framesBounds) return { path: section.path, name: section.name, x: section.x, y: section.y, w: 400, h: 300 };
		return {
			path: section.path,
			name: section.name,
			x: framesBounds.x - SECTION_PAD,
			y: framesBounds.y - SECTION_PAD,
			w: framesBounds.w + 2 * SECTION_PAD,
			h: framesBounds.h + 2 * SECTION_PAD,
		};
	});
	return { items, sections };
}

let htmlProject: Project | null = null;
let htmlComponents = "";
/** The HTML of the frames rendered for `htmlProject`, by frame key. */
let htmlByKey = new Map<string, string>();
/** The HTML of the frames rendered for an earlier project with the same components. */
let earlierHtmlByKey = new Map<string, string>();

/** An edit changes one frame, so the frames whose source and components stay the same keep their HTML. */
function cachedFrameHtml(project: Project, pageText: string, frame: FrameInfo): string {
	if (project !== htmlProject) {
		const components = componentsSource(project);
		if (components !== htmlComponents) earlierHtmlByKey = new Map();
		// A project that rendered no frame, such as one that only the problem check saw, keeps the earlier HTML.
		else if (htmlByKey.size > 0) earlierHtmlByKey = htmlByKey;
		htmlByKey = new Map();
		htmlProject = project;
		htmlComponents = components;
	}
	const key = `${frame.page}\n${frame.path}\n${pageText.slice(frame.node.start, frame.node.end)}`;
	const html = htmlByKey.get(key) ?? earlierHtmlByKey.get(key) ?? renderFrameHtml(project, frame);
	htmlByKey.set(key, html);
	return html;
}

export function bounds(rects: Rect[]): Rect | null {
	if (rects.length === 0) return null;
	const x1 = Math.min(...rects.map((rect) => rect.x));
	const y1 = Math.min(...rects.map((rect) => rect.y));
	const x2 = Math.max(...rects.map((rect) => rect.x + rect.w));
	const y2 = Math.max(...rects.map((rect) => rect.y + rect.h));
	return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

export type LayoutGrid = { columns: number; gutter: number; margin: number };

/** The layout grid of a frame: `grid="columns:12 gutter:24 margin:80"`. */
export function parseGrid(value: string | undefined): LayoutGrid | null {
	if (!value) return null;
	const field = (key: string, fallback: number) => Number(new RegExp(`${key}:(\\d+)`).exec(value)?.[1] ?? fallback);
	return { columns: Math.max(1, field("columns", 12)), gutter: field("gutter", 24), margin: field("margin", 0) };
}

const BOARD_GAP = 64;

/** The system page shows one board per collection, then one board with all text styles. */
function systemBoards(project: Project, sizes: Map<string, { w: number; h: number }>): Item[] {
	const { system } = project;
	const items: Item[] = [];
	let y = 0;
	const add = (root: string, label: string, sub: string, renderHtml: () => string, members?: string[]) => {
		const size = sizes.get(root) ?? { w: 600, h: 200 };
		items.push({ root, kind: "board", x: 0, y, w: size.w, h: size.h, label, sub, renderHtml, autoSize: true, members });
		y += size.h + BOARD_GAP;
	};
	for (const collection of system.collections) add(collection.path, collection.name, collection.modes.join(" · "), () => renderCollectionBoard(collection));
	const styles = system.textStyles.map((textStyle) => textStyle.path);
	add(system.textStylesPath ?? "text-styles", "Text styles", `${styles.length}`, () => renderTextStylesBoard(system), styles);
	return items;
}

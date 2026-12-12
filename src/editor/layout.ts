/** The canvas layout of one page: its sections, frames and component sets. */
import { attrNumber, attrString, elements } from "../core/parse";
import { type Page, type Project, renderComponentHtml, renderFrameHtml } from "../core/project";
import { SYSTEM_PAGE, readSystem, renderCollectionBoard, renderTextStylesBoard } from "../core/tokens";
import type { Rect } from "./boxes";

export type Item = Rect & {
	root: string;
	kind: "frame" | "component" | "board";
	/** Other top-level nodes drawn in this box: the text styles of the system page. */
	members?: string[];
	label: string;
	sub: string;
	html: string;
	/** Frame position is set by attributes; a component set without x/y is placed automatically. */
	autoSize: boolean;
};

export type SectionBox = Rect & { path: string; name: string };

export const SECTION_PAD = 120;
const COMPONENT_GAP = 96;

export function layoutPage(page: Page | undefined, project: Project, sizes: Map<string, { w: number; h: number }>): { items: Item[]; sections: SectionBox[] } {
	if (!page?.doc) return { items: [], sections: [] };
	if (page.name === SYSTEM_PAGE) return { items: systemBoards(page, sizes), sections: [] };
	const items: Item[] = page.frames.map((frame) => ({
		root: frame.path,
		kind: "frame",
		x: frame.x,
		y: frame.y,
		w: frame.w,
		h: frame.h,
		label: frame.name,
		sub: `#${frame.id}`,
		html: renderFrameHtml(project, frame),
		autoSize: false,
	}));

	const right = items.reduce((max, f) => Math.max(max, f.x + f.w), Number.NEGATIVE_INFINITY);
	let cursorY = 0;
	const startX = Number.isFinite(right) ? right + 240 : 0;
	elements(page.doc.children).forEach((node, index) => {
		if (node.tag !== "Component") return;
		const name = attrString(node, "name") ?? "";
		const root = String(index);
		const size = sizes.get(root) ?? { w: 320, h: 120 };
		const hasPosition = node.attrs.some((a) => a.name === "x");
		const x = hasPosition ? attrNumber(node, "x") : startX;
		const y = hasPosition ? attrNumber(node, "y") : cursorY;
		if (!hasPosition) cursorY += size.h + COMPONENT_GAP;
		const def = project.components.get(name);
		items.push({
			root,
			kind: "component",
			x,
			y,
			w: size.w,
			h: size.h,
			label: name,
			sub: def ? def.props.filter((p) => p.values).map((p) => p.name).join(" · ") : "",
			html: renderComponentHtml(project, name),
			autoSize: true,
		});
	});

	const sections: SectionBox[] = page.sections.map((section) => {
		const frames = items.filter((i) => i.root.startsWith(`${section.path}.`));
		if (frames.length === 0) return { path: section.path, name: section.name, x: section.x, y: section.y, w: 400, h: 300 };
		const x1 = Math.min(...frames.map((f) => f.x)) - SECTION_PAD;
		const y1 = Math.min(...frames.map((f) => f.y)) - SECTION_PAD;
		const x2 = Math.max(...frames.map((f) => f.x + f.w)) + SECTION_PAD;
		const y2 = Math.max(...frames.map((f) => f.y + f.h)) + SECTION_PAD;
		return { path: section.path, name: section.name, x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
	});
	return { items, sections };
}

export function bounds(rects: Rect[]): Rect | null {
	if (rects.length === 0) return null;
	const x1 = Math.min(...rects.map((r) => r.x));
	const y1 = Math.min(...rects.map((r) => r.y));
	const x2 = Math.max(...rects.map((r) => r.x + r.w));
	const y2 = Math.max(...rects.map((r) => r.y + r.h));
	return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

const BOARD_GAP = 64;

/** The system page shows one board per collection, then one board with all text styles. */
function systemBoards(page: Page, sizes: Map<string, { w: number; h: number }>): Item[] {
	const system = readSystem(page.doc);
	const items: Item[] = [];
	let y = 0;
	const add = (root: string, label: string, sub: string, html: string, members?: string[]) => {
		const size = sizes.get(root) ?? { w: 600, h: 200 };
		items.push({ root, kind: "board", x: 0, y, w: size.w, h: size.h, label, sub, html, autoSize: true, members });
		y += size.h + BOARD_GAP;
	};
	for (const c of system.collections) add(c.path, c.name, c.modes.join(" · "), renderCollectionBoard(c));
	const styles = system.textStyles.map((t) => t.path);
	add(system.textStylesPath ?? "text-styles", "Text styles", `${styles.length}`, renderTextStylesBoard(system), styles);
	return items;
}

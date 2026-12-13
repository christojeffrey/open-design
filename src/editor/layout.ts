import { framesRightEdge } from "../core/frames";
import { numberAttribute, stringAttribute, elements, isWithin, hasAttribute } from "../core/parse";
import type { ElementNode, Path } from "../core/parse";
import { type Page, type Project, componentsText, renderComponentHtml, renderFrameHtml } from "../core/project";
import { type Frame, frameMarkup, variantPropNames } from "../core/render";
import { TEXT_STYLES_BOARD_PATH, renderCollectionBoard, renderTextStylesBoard } from "../core/boards";
import { SYSTEM_PAGE } from "../core/tokens";
import type { Size } from "../core/geometry";
import { bounds } from "./boxes";
import type { LayoutBox, LayoutGrid, SectionBox } from "./layout.types";

const SECTION_PADDING = 120;
const COMPONENT_GAP = 96;
const BOARD_GAP = 64;

let htmlProject: Project | null = null;
let htmlComponentsText = "";
let htmlByKey = new Map<string, string>();
/** The HTML of the frames rendered for an earlier project with the same components. */
let earlierHtmlByKey = new Map<string, string>();

export function layoutPage(page: Page | undefined, project: Project, sizes: Map<Path, Size> = new Map()): { boxes: LayoutBox[]; sections: SectionBox[] } {
	if (!page?.designTree) return { boxes: [], sections: [] };
	if (page.name === SYSTEM_PAGE) return { boxes: systemBoards(project, sizes), sections: [] };
	const frames = frameBoxes(page, project);
	const topLevelNodes = elements(page.designTree.children);
	const componentSets = componentSetBoxes(topLevelNodes, frames, project, sizes);
	const boxes = [...frames, ...componentSets];
	return { boxes, sections: sectionBoxes(page, boxes) };
}

/** The layout grid of a frame: `grid="columns:12 gutter:24 margin:80"`. */
export function readLayoutGrid(value: string | undefined): LayoutGrid | null {
	if (!value) return null;
	const readNumber = (key: string, fallback: number) => {
		const pattern = new RegExp(`${key}:(\\d+)`);
		const match = pattern.exec(value);
		return Number(match?.[1] ?? fallback);
	};
	const columnCount = readNumber("columns", 12);
	const columns = Math.max(1, columnCount);
	const gutter = readNumber("gutter", 24);
	const margin = readNumber("margin", 0);
	return { columns, gutter, margin };
}

function frameBoxes(page: Page, project: Project): LayoutBox[] {
	return page.frames.map((frame) => ({
		boxPath: frame.path,
		kind: "frame",
		x: frame.x,
		y: frame.y,
		w: frame.w,
		h: frame.h,
		label: frame.name,
		subtitle: `#${frame.id}`,
		renderHtml: () => cachedFrameHtml(project, page.text, frame),
	}));
}

/** A component set without x/y goes in a column to the right of the frames. */
function componentSetBoxes(topLevelNodes: ElementNode[], frames: LayoutBox[], project: Project, sizes: Map<Path, Size>): LayoutBox[] {
	const framesRight = framesRightEdge(frames, 0);
	const columnX = Number.isFinite(framesRight) ? framesRight + 240 : 0;
	let nextY = 0;
	const componentSets: LayoutBox[] = [];
	topLevelNodes.forEach((node, index) => {
		if (node.tag !== "Component") return;
		const componentName = stringAttribute(node, "name") ?? "";
		const boxPath = String(index);
		const size = sizes.get(boxPath) ?? { w: 320, h: 120 };
		const hasPosition = hasAttribute(node, "x");
		const x = hasPosition ? numberAttribute(node, "x") : columnX;
		const y = hasPosition ? numberAttribute(node, "y") : nextY;
		if (!hasPosition) nextY += size.h + COMPONENT_GAP;
		const componentDefinition = project.components.get(componentName);
		const propNames = componentDefinition ? variantPropNames(componentDefinition) : [];
		const subtitle = propNames.join(" · ");
		const renderHtml = () => renderComponentHtml(project, componentName);
		componentSets.push({ boxPath, kind: "component", x, y, w: size.w, h: size.h, label: componentName, subtitle, renderHtml });
	});
	return componentSets;
}

function sectionBoxes(page: Page, boxes: LayoutBox[]): SectionBox[] {
	return page.sections.map((section) => {
		const boxesInSection = boxes.filter((layoutBox) => isWithin(layoutBox.boxPath, section.path));
		const contentBounds = bounds(boxesInSection);
		if (!contentBounds) return { path: section.path, name: section.name, x: section.x, y: section.y, w: 400, h: 300 };
		return {
			path: section.path,
			name: section.name,
			x: contentBounds.x - SECTION_PADDING,
			y: contentBounds.y - SECTION_PADDING,
			w: contentBounds.w + 2 * SECTION_PADDING,
			h: contentBounds.h + 2 * SECTION_PADDING,
		};
	});
}

function systemBoards(project: Project, sizes: Map<Path, Size>): LayoutBox[] {
	const { system } = project;
	const boards: LayoutBox[] = [];
	let y = 0;
	const addBoard = (boxPath: Path, label: string, subtitle: string, renderHtml: () => string, extraRootPaths?: Path[]) => {
		const size = sizes.get(boxPath) ?? { w: 600, h: 200 };
		boards.push({ boxPath, kind: "board", x: 0, y, w: size.w, h: size.h, label, subtitle, renderHtml, extraRootPaths });
		y += size.h + BOARD_GAP;
	};
	for (const collection of system.collections) {
		const modeNames = collection.modes.join(" · ");
		addBoard(collection.path, collection.name, modeNames, () => renderCollectionBoard(collection));
	}
	const textStylePaths = system.textStyles.map((textStyle) => textStyle.path);
	const textStylesBoardPath = system.textStyles[0]?.path ?? TEXT_STYLES_BOARD_PATH;
	addBoard(textStylesBoardPath, "Text styles", `${textStylePaths.length}`, () => renderTextStylesBoard(system), textStylePaths);
	return boards;
}

/** An edit changes one frame, so the frames whose markup and components stay the same keep their HTML. */
function cachedFrameHtml(project: Project, pageText: string, frame: Frame): string {
	if (project !== htmlProject) {
		const latestComponentsText = componentsText(project);
		if (latestComponentsText !== htmlComponentsText) earlierHtmlByKey = new Map();
		// A project that rendered no frame, such as one that only the problem check saw, keeps the earlier HTML.
		else if (htmlByKey.size > 0) earlierHtmlByKey = htmlByKey;
		htmlByKey = new Map();
		htmlProject = project;
		htmlComponentsText = latestComponentsText;
	}
	const htmlCacheKey = `${frame.pageName}\n${frame.path}\n${frameMarkup(pageText, frame)}`;
	const html = htmlByKey.get(htmlCacheKey) ?? earlierHtmlByKey.get(htmlCacheKey) ?? renderFrameHtml(project, frame);
	htmlByKey.set(htmlCacheKey, html);
	return html;
}

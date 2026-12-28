import { frameKey, parseFrameKey } from "./frames";
import { type DesignTree, type ElementNode, type Path, ParseError, stringAttribute, parse, walk } from "./parse";
import { SYSTEM_PAGE, type System, readSystem } from "./tokens";
import {
	type ComponentDefinition,
	type Frame,
	type RenderContext,
	type Section,
	collectComponents,
	sectionsAndFrames,
	renderComponentSetElementHtml,
	renderFrameElement,
	gotoFrameKey,
} from "./render";

export const PAGE_SUFFIX = ".design.jsx";
export const COMPONENTS_PAGE = "components";
/** The page about the whole product. It comes before the feature pages and opens first. */
const PRODUCT_PAGE = "product";
export const PAGE_NAME_PATTERN = /^[\w-]+$/;

type PageError = { message: string; line: number; column: number };

/** A broken page keeps the tree, sections and frames of its last good text. */
export type Page = {
	name: string;
	text: string;
	sections: Section[];
	frames: Frame[];
} & ({ designTree: DesignTree; error: null } | { designTree: DesignTree | null; error: PageError });

export type Project = {
	pages: Page[];
	components: Map<string, ComponentDefinition>;
	system: System;
};

export function isLibraryPage(pageName: string): boolean {
	return pageName === SYSTEM_PAGE || pageName === COMPONENTS_PAGE;
}

export function pageFileName(pageName: string): string {
	return `${pageName}${PAGE_SUFFIX}`;
}

export function pageNameFromFile(file: string): string {
	return file.endsWith(PAGE_SUFFIX) ? file.slice(0, -PAGE_SUFFIX.length) : file;
}

export function sortPages(pages: Page[]): Page[] {
	return [...pages].sort((first, second) => {
		const firstRank = pageRank(first.name);
		const secondRank = pageRank(second.name);
		if (firstRank !== secondRank) return firstRank - secondRank;
		return first.name.localeCompare(second.name);
	});
}

export function parsePage(name: string, text: string, previousPage?: Page): Page {
	try {
		const designTree = parse(text);
		const { sections, frames } = sectionsAndFrames(name, designTree);
		return { name, text, designTree, error: null, sections, frames };
	} catch (error) {
		if (!(error instanceof ParseError)) throw error;
		const message = error.message.replace(/^\d+:\d+ /, "");
		// Keep the last good tree, so the canvas keeps showing the design while the file is broken.
		return {
			name,
			text,
			designTree: previousPage?.designTree ?? null,
			error: { message, line: error.line, column: error.column },
			sections: previousPage?.sections ?? [],
			frames: previousPage?.frames ?? [],
		};
	}
}

export function buildProject(pages: Page[]): Project {
	const sortedPages = sortPages(pages);
	const componentEntries = sortedPages.flatMap((page) => {
		if (!page.designTree) return [];
		const definitions = collectComponents(page.name, page.designTree);
		return definitions.map((definition) => [definition.name, definition] as const);
	});
	const components = new Map(componentEntries);
	const systemPage = pages.find((page) => page.name === SYSTEM_PAGE);
	const system = readSystem(systemPage?.designTree ?? null);
	return { pages: sortedPages, components, system };
}

/** A frame renders the same while this, its own text and its path stay the same. */
export function componentsText(project: Project): string {
	const pageTextEntries = project.pages.map((page) => [page.name, page.text] as const);
	const pageTexts = new Map(pageTextEntries);
	const componentTexts = [...project.components.values()].map((component) => {
		const pageText = pageTexts.get(component.pageName);
		const componentMarkup = pageText?.slice(component.node.start, component.node.end);
		return `${component.pageName}\n${component.line}\n${componentMarkup}`;
	});
	return componentTexts.join("\n");
}

export function renderContextFor(project: Project, pageName: string): RenderContext {
	return { pageName, components: project.components };
}

export function renderFrameHtml(project: Project, frame: Frame): string {
	const context = renderContextFor(project, frame.pageName);
	return renderFrameElement(frame, context).html;
}

export function renderComponentHtml(project: Project, componentName: string): string {
	const definition = project.components.get(componentName);
	if (!definition) return "";
	const context = renderContextFor(project, definition.pageName);
	return renderComponentSetElementHtml(definition, context);
}

export function findFrame(project: Project, key: string): Frame | undefined {
	const { pageName, frameId } = parseFrameKey(key);
	return project.pages.find((candidatePage) => candidatePage.name === pageName)?.frames.find((frame) => frame.id === frameId);
}

export function componentInstanceCounts(project: Project): Map<string, number> {
	const instanceCounts = new Map<string, number>();
	for (const page of project.pages) {
		if (!page.designTree) continue;
		walk(page.designTree.children, (node) => {
			if (!project.components.has(node.tag)) return;
			const previousCount = instanceCounts.get(node.tag) ?? 0;
			instanceCounts.set(node.tag, previousCount + 1);
		});
	}
	return instanceCounts;
}

export function incomingLinks(pages: Page[], key: string): { pageName: string; path: Path; node: ElementNode }[] {
	const links: { pageName: string; path: Path; node: ElementNode }[] = [];
	for (const page of pages) {
		if (!page.designTree) continue;
		walk(page.designTree.children, (node, path) => {
			const goto = stringAttribute(node, "goto");
			if (!goto) return;
			const gotoKey = gotoFrameKey(page.name, goto);
			if (gotoKey === key) links.push({ pageName: page.name, path, node });
		});
	}
	return links;
}

export function frameKeys(project: Project): Set<string> {
	const allFrameKeys = project.pages.flatMap((page) => (page.error ? [] : page.frames.map((frame) => frameKey(page.name, frame.id))));
	return new Set(allFrameKeys);
}

function pageRank(pageName: string): number {
	if (pageName === SYSTEM_PAGE) return 0;
	if (pageName === COMPONENTS_PAGE) return 1;
	return pageName === PRODUCT_PAGE ? 2 : 3;
}

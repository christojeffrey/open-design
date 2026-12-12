/** A design project: the `*.design.jsx` pages of one folder, their components and their problems. */
import { type DesignTree, ParseError, stringAttribute, elements, parse, walk } from "./parse";
import { SYSTEM_PAGE, type System, readSystem } from "./tokens";
import {
	type ComponentDefinition,
	type FrameInfo,
	type Problem,
	type RenderContext,
	type SectionInfo,
	collectComponents,
	sectionsAndFrames,
	renderComponentSet,
	renderFrame,
	resolveGoto,
} from "./render";

export const PAGE_SUFFIX = ".design.jsx";
export const COMPONENTS_PAGE = "components";
/** The file name of a page, without its suffix. */
export const PAGE_NAME = /^[\w-]+$/;

/** The pages that hold the design system. They are not renamed, duplicated or deleted from the editor. */
export function isLibraryPage(name: string): boolean {
	return name === SYSTEM_PAGE || name === COMPONENTS_PAGE;
}

export type Page = {
	name: string;
	text: string;
	designTree: DesignTree | null;
	error: { message: string; line: number; column: number } | null;
	sections: SectionInfo[];
	frames: FrameInfo[];
};

export type Project = {
	pages: Page[];
	components: Map<string, ComponentDefinition>;
	system: System;
};

export function pageName(file: string): string {
	return file.endsWith(PAGE_SUFFIX) ? file.slice(0, -PAGE_SUFFIX.length) : file;
}

/** The system page, then the components page, then the other pages by name. */
export function sortPages<T extends { name: string }>(pages: T[]): T[] {
	return [...pages].sort((first, second) => {
		const rank = (name: string) => (name === SYSTEM_PAGE ? 0 : name === COMPONENTS_PAGE ? 1 : 2);
		if (rank(first.name) !== rank(second.name)) return rank(first.name) - rank(second.name);
		return first.name.localeCompare(second.name);
	});
}

export function loadPage(name: string, text: string, previous?: Page): Page {
	try {
		const designTree = parse(text);
		const { sections, frames } = sectionsAndFrames(name, designTree);
		return { name, text, designTree: designTree, error: null, sections, frames };
	} catch (error) {
		if (!(error instanceof ParseError)) throw error;
		const message = error.message.replace(/^\d+:\d+ /, "");
		// Keep the last good tree, so the canvas keeps showing the design while the file is broken.
		return {
			name,
			text,
			designTree: previous?.designTree ?? null,
			error: { message, line: error.line, column: error.column },
			sections: previous?.sections ?? [],
			frames: previous?.frames ?? [],
		};
	}
}

export function buildProject(pages: Page[]): Project {
	const components = new Map<string, ComponentDefinition>();
	for (const page of sortPages(pages)) if (page.designTree) collectComponents(page.name, page.designTree, components);
	const system = readSystem(pages.find((page) => page.name === SYSTEM_PAGE)?.designTree ?? null);
	return { pages: sortPages(pages), components, system };
}

/** The source of every component. A frame with the same source renders the same while this stays the same. */
export function componentsSource(project: Project): string {
	const pageTexts = new Map(project.pages.map((page) => [page.name, page.text]));
	return [...project.components.values()].map((component) => `${component.page}\n${component.line}\n${pageTexts.get(component.page)?.slice(component.node.start, component.node.end)}`).join("\n");
}

function contextFor(project: Project, page: string): RenderContext {
	return { page, components: project.components, problems: [] };
}

export function renderFrameHtml(project: Project, frame: FrameInfo): string {
	return renderFrame(frame, contextFor(project, frame.page));
}

export function renderComponentHtml(project: Project, name: string): string {
	const componentDefinition = project.components.get(name);
	return componentDefinition ? renderComponentSet(componentDefinition, contextFor(project, componentDefinition.page)) : "";
}

export function findFrame(project: Project, key: string): FrameInfo | undefined {
	const [page, id] = key.split("#");
	return project.pages.find((candidatePage) => candidatePage.name === page)?.frames.find((frame) => frame.id === id);
}

export function instanceCounts(project: Project): Map<string, number> {
	const counts = new Map<string, number>();
	for (const page of project.pages) {
		if (!page.designTree) continue;
		walk(page.designTree.children, (node) => {
			if (project.components.has(node.tag)) counts.set(node.tag, (counts.get(node.tag) ?? 0) + 1);
		});
	}
	return counts;
}

/** The problems that rendering one frame finds: unknown components, wrong props. */
export function frameRenderProblems(project: Project, frame: FrameInfo): Problem[] {
	const context = contextFor(project, frame.page);
	renderFrame(frame, context);
	return context.problems;
}

/** Every problem of the project: parse errors, render errors, broken links, missing mobile frames. */
export function checkProject(project: Project, renderProblems: (frame: FrameInfo) => Problem[] = (frame) => frameRenderProblems(project, frame)): Problem[] {
	const problems: Problem[] = [];
	const keys = new Set<string>();
	for (const page of project.pages) {
		if (page.error) {
			problems.push({ page: page.name, line: page.error.line, message: page.error.message, level: "error" });
			continue;
		}
		const seen = new Set<string>();
		for (const frame of page.frames) {
			if (!stringAttribute(frame.node, "id")) {
				problems.push({ page: page.name, line: frame.line, message: "<Frame> has no id", level: "error" });
			}
			if (seen.has(frame.id)) {
				problems.push({ page: page.name, line: frame.line, message: `frame id "${frame.id}" is used twice`, level: "error" });
			}
			seen.add(frame.id);
			keys.add(`${page.name}#${frame.id}`);
		}
		const topTags = elements(page.designTree?.children ?? []).map((node) => node.tag);
		for (const tag of topTags) {
			const allowed = page.name === SYSTEM_PAGE ? ["Collection", "TextStyle", "Component"] : ["Section", "Frame", "Component"];
			if (!allowed.includes(tag)) {
				problems.push({ page: page.name, line: 1, message: `<${tag}> at the top level; use ${allowed.map((allowedTag) => `<${allowedTag}>`).join(", ")}`, level: "error" });
			}
		}
	}
	for (const page of project.pages) {
		if (!page.designTree || page.error) continue;
		for (const frame of page.frames) {
			problems.push(...renderProblems(frame));
			if (frame.w > 600 && !keys.has(`${page.name}#${frame.id}-mobile`)) {
				problems.push({
					page: page.name,
					line: frame.line,
					message: `frame "${frame.id}" has no mobile frame "${frame.id}-mobile"`,
					level: "warning",
				});
			}
		}
		walk(page.designTree.children, (node) => {
			const goto = stringAttribute(node, "goto");
			if (goto && !keys.has(resolveGoto(page.name, goto))) {
				problems.push({ page: page.name, line: node.line, message: `goto "${goto}" has no frame`, level: "error" });
			}
		});
	}
	const unique = new Map<string, Problem>();
	for (const problem of problems) unique.set(`${problem.page}:${problem.line}:${problem.message}`, problem);
	return [...unique.values()].sort((first, second) => first.page.localeCompare(second.page) || first.line - second.line);
}

export function formatProblem(problem: Problem): string {
	return `${problem.page}${PAGE_SUFFIX}:${problem.line}  ${problem.level}  ${problem.message}`;
}

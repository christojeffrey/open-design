import { MOBILE_BREAKPOINT_WIDTH, frameKey, mobileFrameId } from "./frames";
import { noteTextsById, repeatedNoteProblems, unknownNoteProblems } from "./notes";
import { stringAttribute, elements, walk } from "./parse";
import { type Page, type Project, PAGE_SUFFIX, frameKeys, renderContextFor } from "./project";
import { type Frame, type Problem, gotoFrameKey, renderFrameElement } from "./render";
import { SYSTEM_PAGE } from "./tokens";

const SYSTEM_TOP_TAGS = ["Collection", "TextStyle", "Component"];
const PAGE_TOP_TAGS = ["Section", "Frame", "Component"];

export function frameRenderProblems(project: Project, frame: Frame): Problem[] {
	const context = renderContextFor(project, frame.pageName);
	return renderFrameElement(frame, context).problems;
}

export function findProblems(project: Project, renderProblems: (frame: Frame) => Problem[] = (frame) => frameRenderProblems(project, frame)): Problem[] {
	const existingKeys = frameKeys(project);
	const noteTexts = noteTextsById(project);
	const structureProblems = project.pages.flatMap(pageStructureProblems);
	const contentProblems = project.pages.flatMap((page) => pageContentProblems(page, existingKeys, noteTexts, renderProblems));
	const noteProblems = repeatedNoteProblems(project);
	return uniqueSortedProblems([...structureProblems, ...contentProblems, ...noteProblems]);
}

export function formatProblem(problem: Problem): string {
	return `${problem.pageName}${PAGE_SUFFIX}:${problem.line}  ${problem.level}  ${problem.message}`;
}

function pageStructureProblems(page: Page): Problem[] {
	if (page.error) return [{ pageName: page.name, line: page.error.line, message: page.error.message, level: "error" }];
	const frameProblems = frameIdProblems(page);
	const tagProblems = topTagProblems(page);
	return [...frameProblems, ...tagProblems];
}

function frameIdProblems(page: Page): Problem[] {
	const problems: Problem[] = [];
	const seenFrameIds = new Set<string>();
	for (const frame of page.frames) {
		if (!stringAttribute(frame.node, "id")) {
			problems.push({ pageName: page.name, line: frame.line, message: "<Frame> has no id", level: "error" });
		}
		if (seenFrameIds.has(frame.id)) {
			problems.push({ pageName: page.name, line: frame.line, message: `frame id "${frame.id}" is used twice`, level: "error" });
		}
		seenFrameIds.add(frame.id);
	}
	return problems;
}

function topTagProblems(page: Page): Problem[] {
	const topNodes = elements(page.designTree?.children ?? []);
	const allowed = page.name === SYSTEM_PAGE ? SYSTEM_TOP_TAGS : PAGE_TOP_TAGS;
	const allowedList = allowed.map((allowedTag) => `<${allowedTag}>`).join(", ");
	return topNodes
		.filter((node) => !allowed.includes(node.tag))
		.map((node) => ({ pageName: page.name, line: 1, message: `<${node.tag}> at the top level; use ${allowedList}`, level: "error" }));
}

function pageContentProblems(page: Page, existingKeys: Set<string>, noteTexts: Map<string, string>, renderProblems: (frame: Frame) => Problem[]): Problem[] {
	if (!page.designTree || page.error) return [];
	const problems = page.frames.flatMap((frame) => {
		const frameProblems = renderProblems(frame);
		const missingMobile = missingMobileProblems(page.name, frame, existingKeys);
		return [...frameProblems, ...missingMobile];
	});
	walk(page.designTree.children, (node) => {
		problems.push(...unknownNoteProblems(page, node, noteTexts));
		const goto = stringAttribute(node, "goto");
		if (!goto) return;
		const gotoKey = gotoFrameKey(page.name, goto);
		if (!existingKeys.has(gotoKey)) problems.push({ pageName: page.name, line: node.line, message: `goto "${goto}" has no frame`, level: "error" });
	});
	return problems;
}

function missingMobileProblems(pageName: string, frame: Frame, existingKeys: Set<string>): Problem[] {
	const mobileId = mobileFrameId(frame.id);
	const mobileKey = frameKey(pageName, mobileId);
	if (frame.w <= MOBILE_BREAKPOINT_WIDTH || existingKeys.has(mobileKey)) return [];
	return [{ pageName, line: frame.line, message: `frame "${frame.id}" has no mobile frame "${mobileId}"`, level: "warning" }];
}

export function uniqueSortedProblems(problems: Problem[]): Problem[] {
	const entries = problems.map((problem) => [`${problem.pageName}:${problem.line}:${problem.message}`, problem] as const);
	const problemsByKey = new Map(entries);
	return [...problemsByKey.values()].sort((first, second) => first.pageName.localeCompare(second.pageName) || first.line - second.line);
}

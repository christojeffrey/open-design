/**
 * The problems of a block that was drawn by hand on a page although a component draws it. The design folder declares
 * each block in `design.config.json`, so a fix in the component reaches every place that shows the block.
 */
import { type ElementNode, elements, stringAttribute, walk } from "./parse";
import { COMPONENTS_PAGE, type Project } from "./project";
import type { Problem } from "./render";

/**
 * One selector states a tag (`*` for any), then what the element must have: `class`, `!class` (must not have),
 * `name="value"`, or `!name="value"`. An element is a copy when it matches `element`, its element children match
 * `children` one for one, and it has a child for each selector of `has`.
 */
export type CopyRule = { component: string; element: string; children?: string[]; has?: string[] };

const TOKEN = /!?[\w-]+="[^"]*"|\S+/g;

export function matches(node: ElementNode, selector: string): boolean {
	const [tag, ...conditions] = selector.match(TOKEN) ?? [];
	if (tag !== "*" && node.tag !== tag) return false;
	const classes = new Set((stringAttribute(node, "class") ?? "").split(/\s+/));
	return conditions.every((condition) => {
		const wanted = !condition.startsWith("!");
		const token = wanted ? condition : condition.slice(1);
		const attribute = /^([\w-]+)="(.*)"$/.exec(token);
		return (attribute ? stringAttribute(node, attribute[1]) === attribute[2] : classes.has(token)) === wanted;
	});
}

function isCopy(node: ElementNode, rule: CopyRule): boolean {
	if (!matches(node, rule.element)) return false;
	const children = elements(node.children);
	const { children: exact, has = [] } = rule;
	if (exact && (children.length !== exact.length || !exact.every((selector, index) => matches(children[index], selector)))) return false;
	return has.every((selector) => children.some((child) => matches(child, selector)));
}

/** One error for each hand-built copy in a section or frame, and one for each rule that names no component. */
export function findCopyProblems(project: Project, rules: CopyRule[]): Problem[] {
	const problems: Problem[] = [];
	const known = rules.filter((rule) => {
		if (project.components.has(rule.component)) return true;
		problems.push({ pageName: COMPONENTS_PAGE, line: 1, message: `design.config.json: "copies" names <${rule.component}>, which does not exist`, level: "error" });
		return false;
	});
	for (const page of project.pages) {
		if (!page.designTree || page.error) continue;
		const screens = elements(page.designTree.children).filter((node) => node.tag === "Section" || node.tag === "Frame");
		walk(screens, (node) => {
			const rule = known.find((candidate) => isCopy(node, candidate));
			if (rule) problems.push({ pageName: page.name, line: node.line, message: `hand-built copy of <${rule.component}>; use the component`, level: "error" });
		});
	}
	return problems;
}

import { expect, test } from "bun:test";
import { type CopyRule, findCopyProblems } from "../src/core/copies";
import { buildProject, parsePage } from "../src/core/project";

const components = `<Component name="Toolbar">
	<div class="flex gap-2"><SearchInput /></div>
</Component>
<Component name="AddButton">
	<Button label="Add filter" />
</Component>
<Component name="TwoLine">
	<div class="flex flex-col"><p class="title">a</p><p class="muted">b</p></div>
</Component>
`;

const rules: CopyRule[] = [
	{ component: "Toolbar", element: "div flex !flex-col", has: ["SearchInput"] },
	{ component: "AddButton", element: 'Button label="Add filter"' },
	{ component: "TwoLine", element: "div flex-col", children: ["p title", "p muted"] },
];

const screen = [
	'<Frame id="home">',
	'<div class="flex gap-2"><SearchInput /><Button label="Sweep" /></div>',
	'<div class="flex flex-col"><SearchInput /></div>',
	"<Toolbar><SearchInput /></Toolbar>",
	'<Button label="Add filter" />',
	'<div class="flex flex-col"><p class="title">a</p><p class="muted">b</p></div>',
	'<div class="flex flex-col"><p class="title">a</p><p class="muted">b</p><p class="muted">c</p></div>',
	'<div class="flex flex-col"><p class="muted">b</p><p class="title">a</p></div>',
	"</Frame>",
].join("\n");

const project = buildProject([parsePage("components", components), parsePage("home", screen)]);

test("reports each hand-built copy on a screen, and only those", () => {
	expect(findCopyProblems(project, rules).map((problem) => `${problem.pageName}:${problem.line} ${problem.message}`)).toEqual([
		"home:2 hand-built copy of <Toolbar>; use the component",
		"home:5 hand-built copy of <AddButton>; use the component",
		"home:6 hand-built copy of <TwoLine>; use the component",
	]);
});

test("reports a rule that names a component that does not exist", () => {
	expect(findCopyProblems(project, [{ component: "Missing", element: "div" }]).map((problem) => problem.message)).toEqual(['design.config.json: "copies" names <Missing>, which does not exist']);
});

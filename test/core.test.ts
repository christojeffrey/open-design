import { describe, expect, test } from "bun:test";
import { duplicateNode, insertMany, insertNode, moveNode, unindentedNodeMarkup, sortForRemoval, removeAttribute, removeNode, replaceNode, setAttribute, setTag, setText, renameTakenIds, unwrapNode, wrapNodes, swapComponent } from "../src/core/edit";
import { ParseError, nodeAt, parse, elementText } from "../src/core/parse";
import { noteTextsById, screenBeside } from "../src/core/notes";
import { findProblems } from "../src/core/problems";
import { buildProject, parsePage, renderFrameHtml } from "../src/core/project";

const COMPONENTS = `<Component name="Button">
	<Prop name="intent" values="primary secondary" default="secondary" />
	<Variant intent="primary" class="bg-primary text-primary-foreground" />
	<Variant intent="secondary" class="border bg-background" />
	<button class="inline-flex h-10 px-4 bg-white">
		<Slot />
	</button>
</Component>

<Component name="Field">
	<Prop name="label" />
	<Prop name="placeholder" />
	<label class="flex flex-col gap-1">
		<span class="text-sm"><Text prop="label" /></span>
		<input class="h-10 border" placeholder="{{placeholder}}" />
	</label>
</Component>
`;

const PAGE = `<Section name="Receive" x={0} y={0}>
	<Frame id="receive" name="Receive — Default" x={0} y={0} w={1440} h={900} class="flex">
		<main class="flex flex-1 flex-col gap-6 p-8">
			<h1 class="text-2xl">Receive Transfer Order</h1>
			{/* the bin field */}
			<Field label="Destination bin" placeholder="Select a storage bin" />
			<footer class="flex gap-2">
				<Button goto="#done">Cancel</Button>
				<Button intent="primary" goto="#done">Receive</Button>
			</footer>
		</main>
	</Frame>
	<Frame id="done" name="Done" x={1520} y={0} w={375} h={812}>
		<p>Done</p>
	</Frame>
</Section>
`;

describe("parse", () => {
	test("keeps tags, attributes, text and comments with offsets", () => {
		const designTree = parse(PAGE);
		const frame = nodeAt(designTree, "0.0");
		expect(frame?.tag).toBe("Frame");
		expect(frame?.attributes.map((attribute) => [attribute.name, attribute.value])).toEqual([
			["id", "receive"],
			["name", "Receive — Default"],
			["x", 0],
			["y", 0],
			["w", 1440],
			["h", 900],
			["class", "flex"],
		]);
		const h1 = nodeAt(designTree, "0.0.0.0");
		expect(h1 && elementText(h1)).toBe("Receive Transfer Order");
		expect(h1 && PAGE.slice(h1.start, h1.end)).toBe('<h1 class="text-2xl">Receive Transfer Order</h1>');
		expect(nodeAt(designTree, "0.0.0.1")?.tag).toBe("Field");
		expect(h1?.line).toBe(4);
	});

	test("reports the line of an error", () => {
		const broken = '<Frame id="a">\n\t<div>\n</Frame>';
		let thrown: unknown;
		try {
			parse(broken);
		} catch (error) {
			thrown = error;
		}
		expect(thrown).toBeInstanceOf(ParseError);
		expect(thrown).toMatchObject({ line: 3, column: 1, message: "3:1 </Frame> closes <div> of line 2" });
	});

	test("refuses JavaScript expressions", () => {
		expect(() => parse('<Frame x={a + 1} />')).toThrow("only numbers");
		expect(() => parse("<p>{name}</p>")).toThrow("only {/* comments */}");
	});
});

describe("edit", () => {
	test("setAttribute changes one value and no other character", () => {
		const next = setAttribute(PAGE, "0.0.0.2.1", "intent", "secondary");
		expect(next).toBe(PAGE.replace('<Button intent="primary" goto="#done">', '<Button intent="secondary" goto="#done">'));
	});

	test("setAttribute adds a new attribute in canonical order", () => {
		const next = setAttribute(PAGE, "0.0.0.2.0", "intent", "primary");
		expect(next).toContain('<Button intent="primary" goto="#done">Cancel</Button>');
		const withClass = setAttribute(PAGE, "0.0.0.2.0", "class", "w-full");
		expect(withClass).toContain('<Button goto="#done" class="w-full">Cancel</Button>');
	});

	test("setAttribute writes numbers in braces", () => {
		const next = setAttribute(PAGE, "0.0", "x", 120);
		expect(next).toContain('<Frame id="receive" name="Receive — Default" x={120} y={0}');
	});

	test("removeAttribute removes the attribute and its space", () => {
		const next = removeAttribute(PAGE, "0.0.0.2.1", "intent");
		expect(next).toContain('<Button goto="#done">Receive</Button>');
	});

	test("a valueless attribute can be replaced and removed without joining its neighbors", () => {
		const source = `<h1 hidden locked class="a">Title</h1>\n`;
		const replaced = setAttribute(source, "0", "hidden", "until-found");
		const removed = removeAttribute(source, "0", "hidden");
		expect(replaced).toBe(`<h1 hidden="until-found" locked class="a">Title</h1>\n`);
		expect(removed).toBe(`<h1 locked class="a">Title</h1>\n`);
	});

	test("setText changes the text only", () => {
		const next = setText(PAGE, "0.0.0.0", "Receive TO-0042");
		expect(next).toBe(PAGE.replace("Receive Transfer Order", "Receive TO-0042"));
		const selfClosing = setText(PAGE, "0.0.0.1", "x");
		expect(selfClosing).toContain('<Field label="Destination bin" placeholder="Select a storage bin">x</Field>');
	});

	test("setText keeps markup characters as text that reads back the same", () => {
		const next = setText(PAGE, "0.0.0.0", "qty < 5 {max}");
		const heading = nodeAt(parse(next), "0.0.0.0");
		expect(heading && elementText(heading)).toBe("qty < 5 {max}");
	});

	test("setTag renames both tags and keeps the children", () => {
		expect(setTag('<Card>\n\t<b>x</b>\n</Card>\n', "0", "Panel")).toBe('<Panel>\n\t<b>x</b>\n</Panel>\n');
	});

	test("removeNode removes its whole lines", () => {
		const next = removeNode(PAGE, "0.0.0.0");
		expect(next).not.toContain("<h1");
		expect(next.split("\n").length).toBe(PAGE.split("\n").length - 1);
		parse(next);
	});

	test("moveNode reorders siblings and keeps indent", () => {
		const { text: source, path } = moveNode(PAGE, "0.0.0.2.1", "0.0.0.2", 0);
		expect(path).toBe("0.0.0.2.0");
		expect(source).toContain('\t\t\t\t<Button intent="primary" goto="#done">Receive</Button>\n\t\t\t\t<Button goto="#done">Cancel</Button>');
	});

	test("moveNode into another parent reindents", () => {
		const { text: source, path } = moveNode(PAGE, "0.0.0.0", "0.0.0.2", 2);
		const designTree = parse(source);
		expect(path).toBe("0.0.0.1.2");
		expect(nodeAt(designTree, path)?.tag).toBe("h1");
		expect(source).toContain('\t\t\t\t<h1 class="text-2xl">Receive Transfer Order</h1>\n\t\t\t</footer>');
	});

	test("moveNode to a later sibling counts the index before the move", () => {
		const { text: source, path } = moveNode(PAGE, "0.0.0.0", "0.0.0", 3);
		const designTree = parse(source);
		expect(nodeAt(designTree, path)?.tag).toBe("h1");
		expect(path).toBe("0.0.0.2");
	});

	test("insertNode into a self-closing element opens it", () => {
		const { text: source } = insertNode(PAGE, "0.0.0.1", 0, "<b>x</b>");
		expect(source).toContain('<Field label="Destination bin" placeholder="Select a storage bin">\n\t\t\t\t<b>x</b>\n\t\t\t</Field>');
	});

	test("duplicateNode on a section gives each of its frames a new id", () => {
		const { text: source } = duplicateNode(PAGE, "0");
		const ids = [...source.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
		expect(new Set(ids).size).toBe(ids.length);
	});

	test("duplicateNode on a frame gives a new id and moves it right", () => {
		const { text: source, path } = duplicateNode(PAGE, "0.1");
		expect(path).toBe("0.2");
		expect(source).toContain('<Frame id="done-2" name="Done" x={1975} y={0} w={375} h={812}>');
	});

});

describe("structure edits", () => {
	const NESTED_PAGE = `<Frame id="a" x={0} y={0} w={100} h={100}>
	<div class="flex">
		<p>One</p>
		<p>Two</p>
		<p>Three</p>
	</div>
</Frame>
`;

	test("wrapNodes groups siblings in order", () => {
		const { text: source, path } = wrapNodes(NESTED_PAGE, ["0.0.2", "0.0.0"], '<div class="flex flex-col">');
		expect(path).toBe("0.0.0");
		expect(source).toContain('\t\t<div class="flex flex-col">\n\t\t\t<p>One</p>\n\t\t\t<p>Three</p>\n\t\t</div>\n\t\t<p>Two</p>');
	});

	test("unwrapNode puts the children in place of the parent", () => {
		const { text: source } = unwrapNode(NESTED_PAGE, "0.0");
		expect(source).toBe('<Frame id="a" x={0} y={0} w={100} h={100}>\n\t<p>One</p>\n\t<p>Two</p>\n\t<p>Three</p>\n</Frame>\n');
	});

	test("unwrapNode refuses a parent with its own text, which it cannot keep", () => {
		expect(() => unwrapNode('<div>\n\tHello\n\t<b>x</b>\n</div>\n', "0")).toThrow("has its own text");
	});

	test("unindentedNodeMarkup and replaceNode", () => {
		expect(unindentedNodeMarkup(NESTED_PAGE, "0.0")).toBe('<div class="flex">\n\t<p>One</p>\n\t<p>Two</p>\n\t<p>Three</p>\n</div>');
		const next = replaceNode(NESTED_PAGE, "0.0.1", "<Badge />");
		expect(nodeAt(parse(next), "0.0.1")?.tag).toBe("Badge");
		expect(next).toContain("\t\t<Badge />\n");
	});

	test("insertMany pastes several elements", () => {
		const { text: source, paths } = insertMany(NESTED_PAGE, "0.0", 1, "<b>x</b>\n<i>y</i>");
		expect(paths).toEqual(["0.0.1", "0.0.2"]);
		expect(nodeAt(parse(source), "0.0.2")?.tag).toBe("i");
	});

	test("renameTakenIds renames taken frame ids", () => {
		expect(renameTakenIds('<Frame id="a" /><Frame id="a" />', new Set(["a"]))).toBe('<Frame id="a-2" /><Frame id="a-3" />');
	});

	test("sortForRemoval removes later and deeper first", () => {
		expect(sortForRemoval(["0.1", "0.0", "0.1.2", "1"])).toEqual(["1", "0.1.2", "0.1", "0.0"]);
	});
});

describe("render", () => {
	const STATES = `<Component name="Badge">
	<Prop name="variant" values="muted destructive" default="muted" />
	<Prop name="icon" values="true false" default="false" />
	<div class="group/badge" data-variant="{{variant}}" data-icon="{{icon}}">
		<div class="hidden group-data-[variant=muted]/badge:contents"><Slot /></div>
		<div class="hidden group-data-[variant=destructive]/badge:contents"><span>danger</span></div>
		<Icon name="x" class="group-data-[icon=false]/badge:hidden" />
		<p class="hidden md:block">wide</p>
	</div>
</Component>
`;
	const badges = (instances: string) => {
		const page = `<Frame id="f" x={0} y={0}>\n\t${instances}\n</Frame>\n`;
		const project = buildProject([parsePage("components", STATES), parsePage("badges", page)]);
		return { project, html: renderFrameHtml(project, project.pages[1].frames[0]) };
	};

	test("a state that is never shown renders as an empty element", () => {
		const { html } = badges(`<Badge><b>New</b></Badge>`);
		expect(html).toContain('<div class="hidden group-data-[variant=muted]/badge:contents"><b data-node="0.0.0">New</b></div>');
		expect(html).toContain('<div class="hidden group-data-[variant=destructive]/badge:contents"></div>');
		expect(html).toContain('aria-hidden="true" class="size-4 shrink-0 group-data-[icon=false]/badge:hidden"></svg>');
		expect(html).toContain('<p class="hidden md:block">wide</p>');
	});

	test("a slot is read with the states around it, and an outer group of the same name counts", () => {
		const { html } = badges(`<Badge variant="destructive"><Badge icon="true"><b>New</b></Badge></Badge>`);
		expect(html).toContain('<span>danger</span>');
		expect(html).not.toContain("New");
		const nested = badges(`<Badge><Badge variant="destructive">inner</Badge></Badge>`).html;
		expect(nested).toContain("inner");
	});

	test("check still finds the problems inside a state that is not shown", () => {
		const { project } = badges(`<Badge variant="destructive"><Icon name="nope" /></Badge>`);
		expect(findProblems(project).map((problem) => problem.message)).toContain('icon "nope" is not a lucide icon');
	});

	const project = buildProject([parsePage("components", COMPONENTS), parsePage("transfer", PAGE)]);

	test("instances merge variant classes and carry the page path", () => {
		const html = renderFrameHtml(project, project.pages[1].frames[0]);
		expect(html).toContain('<button class="inline-flex h-10 px-4 bg-primary text-primary-foreground" data-node="0.0.0.2.1" data-goto="transfer#done" data-instance="Button">Receive</button>');
		expect(html).toContain('<button class="inline-flex h-10 px-4 border bg-background" data-node="0.0.0.2.0"');
		expect(html).toContain('<span class="text-sm">Destination bin</span>');
		expect(html).toContain('placeholder="Select a storage bin"');
		expect(html).toContain('style="width:1440px;height:900px"');
	});

	test("check finds broken links, unknown values and missing mobile frames", () => {
		const bad = PAGE.replace('goto="#done">Cancel', 'goto="#nope">Cancel').replace('intent="primary"', 'intent="big"');
		const project = buildProject([parsePage("components", COMPONENTS), parsePage("transfer", bad)]);
		const messages = findProblems(project).map((problem) => problem.message);
		expect(messages).toContain('goto "#nope" has no frame');
		expect(messages).toContain('Button intent="big" is not one of: primary, secondary');
		expect(messages).toContain('frame "receive" has no mobile frame "receive-mobile"');
	});

	test("a note on a layer points to a text of the notes frames", () => {
		const page = `<Frame id="review" w={375}><p note-ids="SC-12 SC-99">Difference</p></Frame>\n<Frame id="rules" notes w={400}><p id="SC-12">Largest first.</p></Frame>\n`;
		const project = buildProject([parsePage("stock-count", page)]);
		expect(noteTextsById(project)).toEqual(new Map([["SC-12", "Largest first."]]));
		expect(renderFrameHtml(project, project.pages[0].frames[0])).toContain('data-note-ids="SC-12 SC-99"');
		expect(findProblems(project).map((problem) => problem.message)).toEqual(['note "SC-99" has no text in a <Frame notes>']);
	});

	test("a note serves every page, and its id is used one time", () => {
		const rules = `<Frame id="rules" notes w={400}><p id="SC-12">Largest first.</p></Frame>\n`;
		const screens = `<Frame id="review" w={375}><p note-ids="SC-12">Difference</p></Frame>\n`;
		const project = buildProject([parsePage("count-prd", rules), parsePage("count", screens)]);
		expect(findProblems(project)).toEqual([]);
		const repeatedProject = buildProject([parsePage("count-prd", rules), parsePage("other-prd", rules)]);
		expect(findProblems(repeatedProject).map((problem) => problem.message)).toEqual(['note "SC-12" is also in count-prd, line 1']);
	});

	test("the product page comes before the feature pages", () => {
		const project = buildProject(["barcode", "product", "components"].map((name) => parsePage(name, "")));
		expect(project.pages.map((page) => page.name)).toEqual(["components", "product", "barcode"]);
	});

	test("the screen beside a frame is in the same section", () => {
		const page = `<Section name="Story"><Frame id="start" /><Frame id="count" /></Section>\n<Section name="Other"><Frame id="list" /></Section>\n`;
		const parsedPage = parsePage("story", page);
		const [start, count] = parsedPage.frames;
		expect(screenBeside(parsedPage, start, 1)?.id).toBe("count");
		expect(screenBeside(parsedPage, count, -1)?.id).toBe("start");
		expect(screenBeside(parsedPage, start, -1)).toBeUndefined();
		expect(screenBeside(parsedPage, count, 1)).toBeUndefined();
	});

	test("a space beside a tag on the same line stays, and a line break does not", () => {
		const page = `<Frame id="why">\n\t<p>\n\t\tThe <b>worker</b> counts.\n\t</p>\n</Frame>\n`;
		const project = buildProject([parsePage("prd", page)]);
		const html = renderFrameHtml(project, project.pages[0].frames[0]);
		expect(html).toContain(">The <b data-node=");
		expect(html).toContain("</b> counts.</p>");
	});

	test("details keep their name, so the browser opens one at a time", () => {
		const project = buildProject([parsePage("story", `<Frame id="count"><details name="questions"><summary name="Ask">RFID?</summary></details></Frame>\n`)]);
		const html = renderFrameHtml(project, project.pages[0].frames[0]);
		expect(html).toContain('<details name="questions"');
		expect(html).not.toContain('name="Ask"');
	});

	test("a broken file keeps the last good tree", () => {
		const good = parsePage("transfer", PAGE);
		const broken = parsePage("transfer", PAGE.replace("</main>", ""), good);
		expect(broken.error).toEqual({ message: "</Frame> closes <main> of line 3", line: 12, column: 2 });
		expect(broken.frames.length).toBe(2);
	});
});

test("swapComponent keeps the children and the layer attributes of the instance", () => {
	const source = '<Button intent="primary" class="w-full">\n\t<b>Save</b>\n</Button>\n';

	expect(swapComponent(source, "0", "Link", ["class"])).toBe('<Link class="w-full">\n\t<b>Save</b>\n</Link>\n');
});


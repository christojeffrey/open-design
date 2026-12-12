import { describe, expect, test } from "bun:test";
import { duplicateNode, insertNode, moveNode, removeAttr, removeNode, replaceClasses, setAttr, setText } from "../src/core/edit";
import { ParseError, nodeAt, parse, textOf } from "../src/core/parse";
import { buildProject, checkProject, loadPage, renderFrameHtml } from "../src/core/project";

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
		const doc = parse(PAGE);
		const frame = nodeAt(doc, "0.0")!;
		expect(frame.tag).toBe("Frame");
		expect(frame.attrs.map((a) => [a.name, a.value])).toEqual([
			["id", "receive"],
			["name", "Receive — Default"],
			["x", 0],
			["y", 0],
			["w", 1440],
			["h", 900],
			["class", "flex"],
		]);
		const h1 = nodeAt(doc, "0.0.0.0")!;
		expect(textOf(h1)).toBe("Receive Transfer Order");
		expect(PAGE.slice(h1.start, h1.end)).toBe('<h1 class="text-2xl">Receive Transfer Order</h1>');
		expect(nodeAt(doc, "0.0.0.1")!.tag).toBe("Field");
		expect(h1.line).toBe(4);
	});

	test("reports the line of an error", () => {
		const broken = '<Frame id="a">\n\t<div>\n</Frame>';
		expect(() => parse(broken)).toThrow(ParseError);
		try {
			parse(broken);
		} catch (error) {
			expect((error as ParseError).line).toBe(3);
			expect((error as ParseError).message).toContain("</Frame> closes <div>");
		}
	});

	test("refuses JavaScript expressions", () => {
		expect(() => parse('<Frame x={a + 1} />')).toThrow("only numbers");
		expect(() => parse("<p>{name}</p>")).toThrow("only {/* comments */}");
	});
});

describe("edit", () => {
	test("setAttr changes one value and no other character", () => {
		const next = setAttr(PAGE, "0.0.0.2.1", "intent", "secondary");
		expect(next).toBe(PAGE.replace('<Button intent="primary" goto="#done">', '<Button intent="secondary" goto="#done">'));
	});

	test("setAttr adds a new attribute in canonical order", () => {
		const next = setAttr(PAGE, "0.0.0.2.0", "intent", "primary");
		expect(next).toContain('<Button intent="primary" goto="#done">Cancel</Button>');
		const withClass = setAttr(PAGE, "0.0.0.2.0", "class", "w-full");
		expect(withClass).toContain('<Button goto="#done" class="w-full">Cancel</Button>');
	});

	test("setAttr writes numbers in braces", () => {
		const next = setAttr(PAGE, "0.0", "x", 120);
		expect(next).toContain('<Frame id="receive" name="Receive — Default" x={120} y={0}');
	});

	test("removeAttr removes the attribute and its space", () => {
		const next = removeAttr(PAGE, "0.0.0.2.1", "intent");
		expect(next).toContain('<Button goto="#done">Receive</Button>');
	});

	test("setText changes the text only", () => {
		const next = setText(PAGE, "0.0.0.0", "Receive TO-0042");
		expect(next).toBe(PAGE.replace("Receive Transfer Order", "Receive TO-0042"));
		const selfClosing = setText(PAGE, "0.0.0.1", "x");
		expect(selfClosing).toContain('<Field label="Destination bin" placeholder="Select a storage bin">x</Field>');
	});

	test("removeNode removes its whole lines", () => {
		const next = removeNode(PAGE, "0.0.0.0");
		expect(next).not.toContain("<h1");
		expect(next.split("\n").length).toBe(PAGE.split("\n").length - 1);
		parse(next);
	});

	test("moveNode reorders siblings and keeps indent", () => {
		const { source, path } = moveNode(PAGE, "0.0.0.2.1", "0.0.0.2", 0);
		expect(path).toBe("0.0.0.2.0");
		expect(source).toContain('\t\t\t\t<Button intent="primary" goto="#done">Receive</Button>\n\t\t\t\t<Button goto="#done">Cancel</Button>');
	});

	test("moveNode into another parent reindents", () => {
		const { source, path } = moveNode(PAGE, "0.0.0.0", "0.0.0.2", 2);
		const doc = parse(source);
		expect(path).toBe("0.0.0.1.2");
		expect(nodeAt(doc, path)!.tag).toBe("h1");
		expect(source).toContain('\t\t\t\t<h1 class="text-2xl">Receive Transfer Order</h1>\n\t\t\t</footer>');
	});

	test("moveNode to a later sibling counts the index before the move", () => {
		const { source, path } = moveNode(PAGE, "0.0.0.0", "0.0.0", 3);
		const doc = parse(source);
		expect(nodeAt(doc, path)!.tag).toBe("h1");
		expect(path).toBe("0.0.0.2");
	});

	test("insertNode into a self-closing element opens it", () => {
		const { source } = insertNode(PAGE, "0.0.0.1", 0, "<b>x</b>");
		expect(source).toContain('<Field label="Destination bin" placeholder="Select a storage bin">\n\t\t\t\t<b>x</b>\n\t\t\t</Field>');
	});

	test("duplicateNode on a frame gives a new id and moves it right", () => {
		const { source, path } = duplicateNode(PAGE, "0.1");
		expect(path).toBe("0.2");
		expect(source).toContain('<Frame id="done-2" name="Done" x={1975} y={0} w={375} h={812}>');
	});

	test("replaceClasses keeps the order of other classes", () => {
		const next = replaceClasses(PAGE, "0.0.0", (c) => c.startsWith("gap-"), ["gap-4"]);
		expect(next).toContain('<main class="flex flex-1 flex-col gap-4 p-8">');
	});
});

describe("render", () => {
	const project = buildProject([loadPage("components", COMPONENTS), loadPage("transfer", PAGE)]);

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
		const p = buildProject([loadPage("components", COMPONENTS), loadPage("transfer", bad)]);
		const messages = checkProject(p).map((x) => x.message);
		expect(messages).toContain('goto "#nope" has no frame');
		expect(messages).toContain('Button intent="big" is not one of: primary, secondary');
		expect(messages).toContain('frame "receive" has no mobile frame "receive-mobile"');
	});

	test("a broken file keeps the last good tree", () => {
		const good = loadPage("transfer", PAGE);
		const broken = loadPage("transfer", PAGE.replace("</main>", ""), good);
		expect(broken.error?.line).toBeGreaterThan(0);
		expect(broken.frames.length).toBe(2);
	});
});

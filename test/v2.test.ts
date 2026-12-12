import { describe, expect, test } from "bun:test";
import { otherClasses, read, sizeClass, sizeOf, spacingClass, spacingPx, write } from "../src/core/classes";
import { insertMany, nodeSource, removalOrder, replaceNode, uniqueIds, unwrapNode, wrapNodes } from "../src/core/edit";
import { nodeAt, parse } from "../src/core/parse";
import { readSystem, systemCss } from "../src/core/tokens";
import { importSystemFromCss } from "../src/server/import-tokens";

describe("class properties", () => {
	const classes = "flex flex-col gap-4 px-6 text-sm text-muted-foreground text-center font-medium bg-primary/80 border border-border rounded-lg hover:bg-muted md:text-lg w-[240px]".split(" ");

	test("reads each property and ignores prefixed classes", () => {
		expect(read(classes, "display")).toBe("flex");
		expect(read(classes, "direction")).toBe("flex-col");
		expect(read(classes, "gap")).toBe("gap-4");
		expect(read(classes, "paddingX")).toBe("px-6");
		expect(read(classes, "fontSize")).toBe("text-sm");
		expect(read(classes, "textColor")).toBe("text-muted-foreground");
		expect(read(classes, "textAlign")).toBe("text-center");
		expect(read(classes, "fill")).toBe("bg-primary/80");
		expect(read(classes, "borderWidth")).toBe("border");
		expect(read(classes, "borderColor")).toBe("border-border");
		expect(read(classes, "radius")).toBe("rounded-lg");
		expect(read(classes, "width")).toBe("w-[240px]");
	});

	test("write replaces in place and keeps others", () => {
		expect(write(classes, "textColor", "text-primary").join(" ")).toContain("text-sm text-primary text-center");
		expect(write(classes, "fill", null)).not.toContain("bg-primary/80");
		expect(write(classes, "fill", null)).toContain("hover:bg-muted");
		expect(write(["p-2"], "gap", "gap-2")).toEqual(["p-2", "gap-2"]);
	});

	test("spacing in px", () => {
		expect(spacingPx("gap-4")).toBe(16);
		expect(spacingPx("p-[13px]")).toBe(13);
		expect(spacingPx("gap-px")).toBe(1);
		expect(spacingClass("gap", 16)).toBe("gap-4");
		expect(spacingClass("gap", 6)).toBe("gap-1.5");
		expect(spacingClass("gap", 13)).toBe("gap-[13px]");
	});

	test("size modes", () => {
		expect(sizeOf(["w-full"], "width").mode).toBe("fill");
		expect(sizeOf(["flex-1"], "width").mode).toBe("fill");
		expect(sizeOf(["w-fit"], "width").mode).toBe("hug");
		expect(sizeOf(["w-60"], "width")).toMatchObject({ mode: "fixed", px: 240 });
		expect(sizeClass("height", "fixed", 37)).toBe("h-[37px]");
	});
});

describe("class fields", () => {
	test("other classes are the ones that no field owns", () => {
		expect(otherClasses("flex gap-6 p-8 hover:bg-muted md:flex-row truncate select-none".split(" "))).toEqual(["hover:bg-muted", "md:flex-row", "truncate", "select-none"]);
	});
});

describe("system page", () => {
	const SYSTEM = `<Collection name="Color" modes="light dark">
	<Variable name="primary" type="color" light="#f4c438" dark="#e0b020" />
	<Variable name="brand-ink" type="color" value="#111" />
</Collection>
<Collection name="Shape">
	<Variable name="radius" type="length" value="0.5rem" />
	<Variable name="sans" type="font" value="Inter, sans-serif" />
</Collection>
<TextStyle name="page-title" class="text-xl font-semibold" />
`;

	test("reads collections, modes and text styles", () => {
		const system = readSystem(parse(SYSTEM));
		expect(system.collections.map((c) => c.modes)).toEqual([["light", "dark"], ["value"]]);
		expect(system.collections[0].variables[1].values).toEqual({ light: "#111", dark: "#111" });
		expect(system.textStyles[0]).toMatchObject({ name: "page-title", classes: "text-xl font-semibold", path: "2" });
	});

	test("compiles to CSS with modes, theme colors and type utilities", () => {
		const css = systemCss(readSystem(parse(SYSTEM)));
		expect(css).toContain(":root {\n\t--primary: #f4c438;\n\t--brand-ink: #111;\n\t--radius: 0.5rem;\n\t--sans: Inter, sans-serif;\n}");
		expect(css).toContain('.dark, [data-mode="dark"] {\n\t--primary: #e0b020;');
		expect(css).toContain("--color-primary: var(--primary);");
		expect(css).toContain("--font-sans: var(--sans);");
		expect(css).toContain("@utility type-page-title {\n\t@apply text-xl font-semibold;\n}");
	});

	test("imports variables from the example CSS", () => {
		const text = importSystemFromCss("/Users/jeff/projects/my-app/src/index.css");
		const system = readSystem(parse(text));
		const primary = system.collections[0].variables.find((v) => v.name === "primary");
		expect(primary?.values.light).toBe("oklch(0.795 0.18 88)");
		expect(system.collections[0].variables.length).toBeGreaterThan(20);
	});
});

describe("structure edits", () => {
	const PAGE = `<Frame id="a" x={0} y={0} w={100} h={100}>
	<div class="flex">
		<p>One</p>
		<p>Two</p>
		<p>Three</p>
	</div>
</Frame>
`;

	test("wrapNodes groups siblings in order", () => {
		const { source, path } = wrapNodes(PAGE, ["0.0.2", "0.0.0"], '<div class="flex flex-col">');
		expect(path).toBe("0.0.0");
		expect(source).toContain('\t\t<div class="flex flex-col">\n\t\t\t<p>One</p>\n\t\t\t<p>Three</p>\n\t\t</div>\n\t\t<p>Two</p>');
	});

	test("unwrapNode puts the children in place of the parent", () => {
		const { source } = unwrapNode(PAGE, "0.0");
		expect(source).toBe('<Frame id="a" x={0} y={0} w={100} h={100}>\n\t<p>One</p>\n\t<p>Two</p>\n\t<p>Three</p>\n</Frame>\n');
	});

	test("nodeSource and replaceNode", () => {
		expect(nodeSource(PAGE, "0.0")).toBe('<div class="flex">\n\t<p>One</p>\n\t<p>Two</p>\n\t<p>Three</p>\n</div>');
		const next = replaceNode(PAGE, "0.0.1", "<Badge />");
		expect(nodeAt(parse(next), "0.0.1")?.tag).toBe("Badge");
		expect(next).toContain("\t\t<Badge />\n");
	});

	test("insertMany pastes several elements", () => {
		const { source, paths } = insertMany(PAGE, "0.0", 1, "<b>x</b>\n<i>y</i>");
		expect(paths).toEqual(["0.0.1", "0.0.2"]);
		expect(nodeAt(parse(source), "0.0.2")?.tag).toBe("i");
	});

	test("uniqueIds renames taken frame ids", () => {
		expect(uniqueIds('<Frame id="a" /><Frame id="a" />', new Set(["a"]))).toBe('<Frame id="a-2" /><Frame id="a-3" />');
	});

	test("removalOrder removes later and deeper first", () => {
		expect(removalOrder(["0.1", "0.0", "0.1.2", "1"])).toEqual(["1", "0.1.2", "0.1", "0.0"]);
	});
});

import { describe, expect, test } from "bun:test";
import { otherClasses, readProperty, sizeClass, readSize, spacingClass, spacingPx, writeProperty } from "../src/core/classes";

describe("class properties", () => {
	const classes = "flex flex-col gap-4 px-6 text-sm text-muted-foreground text-center font-medium bg-primary/80 border border-border rounded-lg hover:bg-muted md:text-lg w-[240px]".split(" ");

	test("reads each property and ignores prefixed classes", () => {
		expect(readProperty(classes, "display")).toBe("flex");
		expect(readProperty(classes, "direction")).toBe("flex-col");
		expect(readProperty(classes, "gap")).toBe("gap-4");
		expect(readProperty(classes, "paddingX")).toBe("px-6");
		expect(readProperty(classes, "fontSize")).toBe("text-sm");
		expect(readProperty(classes, "textColor")).toBe("text-muted-foreground");
		expect(readProperty(classes, "textAlign")).toBe("text-center");
		expect(readProperty(classes, "background")).toBe("bg-primary/80");
		expect(readProperty(classes, "borderWidth")).toBe("border");
		expect(readProperty(classes, "borderColor")).toBe("border-border");
		expect(readProperty(classes, "radius")).toBe("rounded-lg");
		expect(readProperty(classes, "width")).toBe("w-[240px]");
	});

	test("writeProperty replaces in place and keeps others", () => {
		expect(writeProperty(classes, "textColor", "text-primary").join(" ")).toContain("text-sm text-primary text-center");
		expect(writeProperty(classes, "background", null)).not.toContain("bg-primary/80");
		expect(writeProperty(classes, "background", null)).toContain("hover:bg-muted");
		expect(writeProperty(["p-2"], "gap", "gap-2")).toEqual(["p-2", "gap-2"]);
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
		expect(readSize(["w-full"], "width").mode).toBe("fill");
		expect(readSize(["flex-1"], "width").mode).toBe("fill");
		expect(readSize(["w-fit"], "width").mode).toBe("hug");
		expect(readSize(["w-60"], "width")).toMatchObject({ mode: "fixed", px: 240 });
		expect(sizeClass("height", "fixed", 37)).toBe("h-[37px]");
	});
});

describe("class fields", () => {
	test("other classes are the ones that no field owns", () => {
		expect(otherClasses("flex gap-6 p-8 hover:bg-muted md:flex-row truncate select-none".split(" "))).toEqual(["hover:bg-muted", "md:flex-row", "truncate", "select-none"]);
	});
});

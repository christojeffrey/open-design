import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readDesignConfig } from "../src/server/config";

function makeFolder(files: Record<string, string>): string {
	const folder = mkdtempSync(join(tmpdir(), "open-design-"));
	for (const [file, text] of Object.entries(files)) writeFileSync(join(folder, file), text);
	return folder;
}

describe("readDesignConfig", () => {
	test("reads the css of the .opd file, relative to the folder", () => {
		const folder = makeFolder({ "shop.opd": `{ "css": "styles/index.css" }` });
		expect(readDesignConfig(folder)).toEqual({ css: join(folder, "styles/index.css") });
	});

	test("a folder with no .opd file has no css", () => {
		const folder = makeFolder({ "home.design.jsx": "" });
		expect(readDesignConfig(folder)).toEqual({ css: null });
	});

	test("a folder with two .opd files is an error", () => {
		const folder = makeFolder({ "a.opd": "{}", "b.opd": "{}" });
		expect(() => readDesignConfig(folder)).toThrow("more than one .opd file: a.opd, b.opd");
	});
});

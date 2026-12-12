import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "../src/core/parse";
import { readSystem, systemCss } from "../src/core/tokens";
import { importSystemFromCss } from "../src/server/import-tokens";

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
		expect(system.collections.map((collection) => collection.modes)).toEqual([["light", "dark"], ["value"]]);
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

	test("imports the :root and .dark variables of a CSS file and its local imports", () => {
		const folder = mkdtempSync(join(tmpdir(), "jeff-design-"));
		const cssPath = join(folder, "index.css");
		writeFileSync(cssPath, '@import "tailwindcss";\n@import "./theme.css";\n:root { --radius: 0.5rem; }\n');
		writeFileSync(join(folder, "theme.css"), ":root {\n\t--primary: oklch(0.795 0.18 88);\n\t--sans: Inter, sans-serif;\n}\n.dark { --primary: oklch(0.7 0.1 88); }\n");
		expect(importSystemFromCss(cssPath)).toBe(
			`{/* Imported from ${cssPath}. These values override the project CSS in every frame. */}

<Collection name="Color" modes="light dark">
	<Variable name="primary" type="color" light="oklch(0.795 0.18 88)" dark="oklch(0.7 0.1 88)" />
</Collection>

<Collection name="Other">
	<Variable name="sans" type="font" value="Inter, sans-serif" />
	<Variable name="radius" type="length" value="0.5rem" />
</Collection>
`,
		);
	});
});

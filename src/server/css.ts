import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { compile } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";
// Embedded in the `open-design` executable, which has no node_modules to resolve "tailwindcss" from.
import embeddedTailwind from "tailwindcss/index.css" with { type: "file" };

export type CssCompiler = { build: (texts: string[]) => string; assetPath: (url: string) => string | null };

const ASSET = /url\((['"]?)(?!data:|https?:|\/asset\/)([^'")]+)\1\)/g;

/** `cssPath` null gives Tailwind with its default theme. `systemPageCss` is added after it. */
export async function createCssCompiler(cssPath: string | null, systemPageCss = ""): Promise<CssCompiler> {
	const baseFolder = cssPath ? dirname(cssPath) : import.meta.dir;
	const input = `${cssPath ? `@import ${JSON.stringify(cssPath)};` : '@import "tailwindcss";'}\n${systemPageCss}`;
	const compiler = await compile(input, {
		base: baseFolder,
		from: cssPath ?? undefined,
		shouldRewriteUrls: true,
		onDependency: () => {},
		customCssResolver: resolveTailwind,
	});
	const scanner = new Scanner({});
	const assets = new Set<string>();
	return {
		build(texts) {
			const contents = texts.map((content) => ({ content, extension: "html" }));
			const candidates = scanner.scanFiles(contents);
			const css = compiler.build(candidates);
			// Asset URLs are relative to the CSS file. The page loads the CSS from `/<folder>/api/css`, so this gives `/<folder>/asset/`.
			return css.replace(ASSET, (_, quote: string, url: string) => {
				const urlPath = url.split(/[?#]/)[0];
				const assetFilePath = resolve(baseFolder, urlPath);
				if (!existsSync(assetFilePath)) return `url(${quote}${url}${quote})`;
				assets.add(assetFilePath);
				return `url(${quote}../asset${assetFilePath}${quote})`;
			});
		},
		assetPath(path) {
			return assets.has(path) ? path : null;
		},
	};
}

/** All frames share one canvas document, so width queries and viewport units must follow each frame's container. */
export function containerCss(css: string): string {
	return css
		.replace(/@media \((width [<>]=? [^)]+)\)/g, "@container ($1)")
		// Declarations only: a selector such as `.h-\[50vh\]` must keep its name.
		.replace(/^\s*[\w-]+: [^{}]*;$/gm, (declaration) => declaration.replace(/(\d)[dsl]?v([wh])\b/g, "$1cq$2"));
}

async function resolveTailwind(id: string, base: string): Promise<string | undefined> {
	if (id !== "tailwindcss") return undefined;
	try {
		return Bun.resolveSync("tailwindcss/index.css", base);
	} catch {
		return embeddedTailwind;
	}
}

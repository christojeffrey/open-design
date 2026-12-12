/** Compiles the project's own Tailwind CSS with the classes found in the design files. */
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { compile } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";

export type CssCompiler = { build: (texts: string[]) => string; assetPath: (url: string) => string | null };

const ASSET = /url\((['"]?)(?!data:|https?:|\/asset\/)([^'")]+)\1\)/g;

/** `cssPath` null gives Tailwind with its default theme. `extra` is CSS added after it (the system page). */
export async function createCssCompiler(cssPath: string | null, extra = ""): Promise<CssCompiler> {
	const base = cssPath ? dirname(cssPath) : import.meta.dir;
	const input = `${cssPath ? `@import ${JSON.stringify(cssPath)};` : '@import "tailwindcss";'}\n${extra}`;
	const compiler = await compile(input, {
		base,
		from: cssPath ?? undefined,
		shouldRewriteUrls: true,
		onDependency: () => {},
	});
	const scanner = new Scanner({});
	const assets = new Set<string>();
	return {
		build(texts) {
			const candidates = scanner.scanFiles(texts.map((content) => ({ content, extension: "html" })));
			const css = compiler.build(candidates);
			// Asset URLs are relative to the CSS file; serve them through /asset/.
			return css.replace(ASSET, (_, quote: string, url: string) => {
				const absolute = resolve(base, url.split(/[?#]/)[0]);
				if (!existsSync(absolute)) return `url(${quote}${url}${quote})`;
				assets.add(absolute);
				return `url(${quote}/asset${absolute}${quote})`;
			});
		},
		assetPath(path) {
			return assets.has(path) ? path : null;
		},
	};
}

/** Serves the editor, reads and writes the design files, watches them, and compiles their CSS. */
import { existsSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, watch, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { join, resolve } from "node:path";
import type { ServerWebSocket } from "bun";
import { PAGE_SUFFIX, buildProject, findFrame, loadPage, pageName, renderComponentHtml, renderFrameHtml } from "../core/project";
import editor from "../editor/index.html";
import { COMMENTS_SUFFIX } from "../core/comments";
import { SYSTEM_PAGE, colorVariables, systemCss } from "../core/tokens";
import { type CssCompiler, createCssCompiler } from "./css";
import { colorTokens, importSystemFromCss } from "./import-tokens";

export type ServerOptions = { root: string; port?: number; watchFiles?: boolean };

export type Config = { css: string | null };

/** A string field of a parsed JSON value, or undefined. */
function stringField(value: unknown, key: string): string | undefined {
	if (typeof value !== "object" || value === null || !(key in value)) return undefined;
	const field: unknown = Reflect.get(value, key);
	return typeof field === "string" ? field : undefined;
}

export function readConfig(root: string): Config {
	const path = join(root, "design.config.json");
	if (!existsSync(path)) return { css: null };
	const raw: unknown = JSON.parse(readFileSync(path, "utf8"));
	const cssPath = stringField(raw, "css");
	const css = cssPath ? resolve(root, cssPath.replace(/^~(?=\/)/, homedir())) : null;
	return { css };
}

export const FRAME_STYLE = "html,body{margin:0;padding:0;overflow:hidden;background:transparent;min-width:0;min-height:0;width:auto;height:auto}";

export function frameDocument(body: string, cssVersion: number, theme = ""): string {
	return `<!doctype html><html class="${theme}"><head><meta charset="utf-8"><link rel="stylesheet" href="/api/css?v=${cssVersion}"><style>${FRAME_STYLE}</style></head><body>${body}</body></html>`;
}

export async function startServer(options: ServerOptions) {
	const root = resolve(options.root);
	const config = readConfig(root);
	const texts = new Map<string, string>();
	const mtimes = new Map<string, number>();
	/** The comments files, by page name. Their mtimes are kept under the file name. */
	const comments = new Map<string, string>();
	for (const file of readdirSync(root)) {
		const path = join(root, file);
		if (file.endsWith(PAGE_SUFFIX)) {
			texts.set(pageName(file), readFileSync(path, "utf8"));
			mtimes.set(pageName(file), statSync(path).mtimeMs);
		} else if (file.endsWith(COMMENTS_SUFFIX)) {
			comments.set(file.slice(0, -COMMENTS_SUFFIX.length), readFileSync(path, "utf8"));
			mtimes.set(file, statSync(path).mtimeMs);
		}
	}
	const commentsFile = (name: string) => join(root, `${name}${COMMENTS_SUFFIX}`);

	const project = () => buildProject([...texts].map(([name, text]) => loadPage(name, text)));

	let compiler: CssCompiler;
	let compilerExtra = "";
	let cssError: string | null = null;
	const makeCompiler = async (extra: string) => {
		try {
			compiler = await createCssCompiler(config.css, extra);
			cssError = null;
		} catch (error) {
			cssError = `Cannot compile the CSS: ${(error instanceof Error ? error.message : String(error))}`;
			compiler = await createCssCompiler(config.css).catch(() => createCssCompiler(null));
		}
		compilerExtra = extra;
	};
	await makeCompiler(systemCss(project().system));

	let css = "";
	let cssVersion = 0;
	let building: Promise<boolean> = Promise.resolve(false);
	/** The classes come from the files and from the rendered HTML (renderer classes, {{prop}} values). */
	const rebuildCss = (): Promise<boolean> => {
		building = building.then(async () => {
			const p = project();
			const extra = systemCss(p.system);
			if (extra !== compilerExtra) await makeCompiler(extra);
			const rendered = p.pages.flatMap((page) => page.frames.map((frame) => renderFrameHtml(p, frame)));
			for (const name of p.components.keys()) rendered.push(renderComponentHtml(p, name));
			const classes = p.system.textStyles.map((t) => `type-${t.name}`).join(" ");
			const next = compiler.build([...texts.values(), ...rendered, classes]);
			if (next === css) return false;
			css = next;
			cssVersion++;
			return true;
		});
		return building;
	};
	await rebuildCss();

	const sockets = new Set<ServerWebSocket<unknown>>();
	const broadcast = (message: object) => {
		const text = JSON.stringify(message);
		for (const socket of sockets) socket.send(text);
	};

	const pageChanged = (name: string, text: string | null) => {
		if (text === null) {
			if (!texts.delete(name)) return;
			broadcast({ type: "remove", name });
		} else {
			if (texts.get(name) === text) return;
			texts.set(name, text);
			broadcast({ type: "page", name, text });
		}
		rebuildCss().then((changed) => {
			if (changed) broadcast({ type: "css", version: cssVersion, error: cssError });
		});
	};

	const commentsChanged = (name: string, text: string | null) => {
		if (text === null ? !comments.delete(name) : comments.get(name) === text) return;
		if (text !== null) comments.set(name, text);
		broadcast({ type: "comments", name, text });
	};

	/** Reads every page whose modification time changed. fs.watch on macOS misses renames (sed -i), so this also runs on a timer. */
	const rescan = () => {
		const seen = new Set<string>();
		const seenComments = new Set<string>();
		for (const file of readdirSync(root)) {
			if (file.endsWith(COMMENTS_SUFFIX)) {
				const name = file.slice(0, -COMMENTS_SUFFIX.length);
				seenComments.add(name);
				let mtime: number;
				try {
					mtime = statSync(join(root, file)).mtimeMs;
				} catch {
					continue;
				}
				if (mtimes.get(file) === mtime) continue;
				mtimes.set(file, mtime);
				commentsChanged(name, readFileSync(join(root, file), "utf8"));
				continue;
			}
			if (!file.endsWith(PAGE_SUFFIX)) continue;
			const name = pageName(file);
			seen.add(name);
			let mtime: number;
			try {
				mtime = statSync(join(root, file)).mtimeMs;
			} catch {
				continue;
			}
			if (mtimes.get(name) === mtime) continue;
			mtimes.set(name, mtime);
			pageChanged(name, readFileSync(join(root, file), "utf8"));
		}
		for (const name of [...texts.keys()]) {
			if (!seen.has(name)) {
				mtimes.delete(name);
				pageChanged(name, null);
			}
		}
		for (const name of [...comments.keys()]) {
			if (!seenComments.has(name)) {
				mtimes.delete(`${name}${COMMENTS_SUFFIX}`);
				commentsChanged(name, null);
			}
		}
	};
	let debounce: Timer | undefined;
	const watching = options.watchFiles !== false;
	const watcher = watching
		? watch(root, () => {
				clearTimeout(debounce);
				debounce = setTimeout(rescan, 30);
			})
		: null;
	const poll = watching ? setInterval(rescan, 500) : null;

	const server = Bun.serve({
		port: options.port ?? 4400,
		development: { hmr: false, console: false },
		routes: {
			"/": editor,
			"/api/project": () =>
				Response.json({
					root,
					css: config.css,
					cssError,
					cssVersion,
					system: SYSTEM_PAGE,
					author: userInfo().username,
					pages: [...texts].map(([name, text]) => ({ name, text })),
					comments: [...comments].map(([name, text]) => ({ name, text })),
				}),
			"/api/css": () => new Response(css, { headers: { "content-type": "text/css", "cache-control": "no-store" } }),
			"/api/frame-shell": () => new Response(frameDocument("", cssVersion), { headers: { "content-type": "text/html" } }),
			"/api/page/:name": {
				PUT: async (request) => {
					const name = request.params.name;
					if (!/^[\w-]+$/.test(name)) return new Response("bad page name", { status: 400 });
					const text = await request.text();
					const file = join(root, `${name}${PAGE_SUFFIX}`);
					writeFileSync(file, text);
					mtimes.set(name, statSync(file).mtimeMs);
					pageChanged(name, text);
					return Response.json({ ok: true, cssVersion });
				},
			},
			"/api/comments/:name": {
				PUT: async (request) => {
					const name = request.params.name;
					if (!/^[\w-]+$/.test(name)) return new Response("bad page name", { status: 400 });
					const text = await request.text();
					const file = commentsFile(name);
					if (text.trim() === "") {
						if (existsSync(file)) unlinkSync(file);
						mtimes.delete(`${name}${COMMENTS_SUFFIX}`);
						commentsChanged(name, null);
					} else {
						writeFileSync(file, text);
						mtimes.set(`${name}${COMMENTS_SUFFIX}`, statSync(file).mtimeMs);
						commentsChanged(name, text);
					}
					return Response.json({ ok: true });
				},
			},
			"/api/page/:name/rename": {
				POST: async (request) => {
					const name = request.params.name;
					const to = stringField(await request.json(), "to") ?? "";
					if (!/^[\w-]+$/.test(to) || !texts.has(name)) return new Response("bad page name", { status: 400 });
					if (texts.has(to) || existsSync(join(root, `${to}${PAGE_SUFFIX}`))) return new Response(`a page ${to} exists`, { status: 409 });
					renameSync(join(root, `${name}${PAGE_SUFFIX}`), join(root, `${to}${PAGE_SUFFIX}`));
					const text = texts.get(name)!;
					mtimes.delete(name);
					mtimes.set(to, statSync(join(root, `${to}${PAGE_SUFFIX}`)).mtimeMs);
					pageChanged(name, null);
					pageChanged(to, text);
					const notes = comments.get(name);
					if (notes !== undefined && existsSync(commentsFile(name))) {
						renameSync(commentsFile(name), commentsFile(to));
						mtimes.delete(`${name}${COMMENTS_SUFFIX}`);
						mtimes.set(`${to}${COMMENTS_SUFFIX}`, statSync(commentsFile(to)).mtimeMs);
						commentsChanged(name, null);
						commentsChanged(to, notes);
					}
					return Response.json({ ok: true });
				},
			},
			"/api/page/:name/delete": {
				POST: (request) => {
					const name = request.params.name;
					if (!texts.has(name)) return new Response("no such page", { status: 404 });
					unlinkSync(join(root, `${name}${PAGE_SUFFIX}`));
					mtimes.delete(name);
					pageChanged(name, null);
					if (existsSync(commentsFile(name))) {
						unlinkSync(commentsFile(name));
						mtimes.delete(`${name}${COMMENTS_SUFFIX}`);
						commentsChanged(name, null);
					}
					return Response.json({ ok: true });
				},
			},
			"/api/colors": () => {
				const system = project().system;
				const first = (v: { values: Record<string, string> }) => Object.values(v.values)[0] ?? "";
				return Response.json(colorTokens(config.css, colorVariables(system).map((v) => ({ name: v.name, value: first(v) }))));
			},
			"/api/system/import": {
				POST: () => {
					if (!config.css) return new Response("design.config.json has no css", { status: 400 });
					return new Response(importSystemFromCss(config.css));
				},
			},
			"/frame": (request) => {
				const key = new URL(request.url).searchParams.get("key") ?? "";
				const p = project();
				const frame = findFrame(p, key);
				const body = frame
					? renderFrameHtml(p, frame)
					: key.startsWith("component:")
						? renderComponentHtml(p, key.slice("component:".length))
						: "";
				if (!body) return new Response(`no frame ${key}`, { status: 404 });
				const theme = frame ? (/\bdata-theme="([\w-]+)"/.exec(body)?.[1] ?? "") : "";
				return new Response(frameDocument(body, cssVersion, theme), { headers: { "content-type": "text/html" } });
			},
		},
		fetch(request, server) {
			const url = new URL(request.url);
			if (url.pathname === "/ws" && server.upgrade(request)) return;
			if (url.pathname.startsWith("/asset/")) {
				const path = compiler.assetPath(decodeURIComponent(url.pathname.slice("/asset".length)));
				if (path) return new Response(Bun.file(path));
			}
			return new Response("not found", { status: 404 });
		},
		websocket: {
			open: (socket) => void sockets.add(socket),
			close: (socket) => void sockets.delete(socket),
			message: () => {},
		},
	});

	return {
		url: `http://localhost:${server.port}`,
		project,
		stop: () => {
			watcher?.close();
			if (poll) clearInterval(poll);
			server.stop(true);
		},
	};
}

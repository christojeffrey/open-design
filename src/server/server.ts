/** Serves the editor, reads and writes the design files, watches them, and compiles their CSS. */
import { existsSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, watch, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { join, resolve } from "node:path";
import type { ServerWebSocket } from "bun";
import { PAGE_NAME, PAGE_SUFFIX, type Project, buildProject, componentsSource, findFrame, loadPage, pageName, renderComponentHtml, renderFrameHtml } from "../core/project";
import editor from "../editor/index.html";
import { COMMENTS_SUFFIX } from "../core/comments";
import { SYSTEM_PAGE, type Variable, colorVariables, systemCss } from "../core/tokens";
import { type CssCompiler, createCssCompiler } from "./css";
import { colorTokens, importSystemFromCss } from "./import-tokens";

export type ServerOptions = { root: string; host?: string; port?: number; watchFiles?: boolean };

type Config = { css: string | null };

/** A message from the server to each open editor, when a file changes on disk. */
export type ServerMessage =
	| { type: "page"; name: string; text: string }
	| { type: "remove"; name: string }
	| { type: "comments"; name: string; text: string | null }
	| { type: "css"; version: number; error: string | null };

/** `~/x` → `/Users/<user>/x`. */
export function expandHome(path: string): string {
	return path.replace(/^~(?=\/)/, homedir());
}

/** The project of a design folder, read from its page files. */
export function readProject(root: string): Project {
	const pageFiles = readdirSync(root).filter((file) => file.endsWith(PAGE_SUFFIX));
	return buildProject(pageFiles.map((file) => loadPage(pageName(file), readFileSync(join(root, file), "utf8"))));
}

function stringField(value: unknown, key: string): string | undefined {
	if (typeof value !== "object" || value === null || !(key in value)) return undefined;
	const field: unknown = Reflect.get(value, key);
	return typeof field === "string" ? field : undefined;
}

function readConfig(root: string): Config {
	const path = join(root, "design.config.json");
	if (!existsSync(path)) return { css: null };
	const raw: unknown = JSON.parse(readFileSync(path, "utf8"));
	const cssPath = stringField(raw, "css");
	const css = cssPath ? resolve(root, expandHome(cssPath)) : null;
	return { css };
}

const FRAME_STYLE = "html,body{margin:0;padding:0;overflow:hidden;background:transparent;min-width:0;min-height:0;width:auto;height:auto}";

function frameDocument(body: string, cssVersion: number, theme = ""): string {
	return `<!doctype html><html class="${theme}"><head><meta charset="utf-8"><link rel="stylesheet" href="/api/css?v=${cssVersion}"><style>${FRAME_STYLE}</style></head><body>${body}</body></html>`;
}

/** All frames share one canvas document, so width queries and viewport units must follow each frame's container. */
export function containerCss(css: string): string {
	return css
		.replace(/@media \((width [<>]=? [^)]+)\)/g, "@container ($1)")
		// Declarations only: a selector such as `.h-\[50vh\]` must keep its name.
		.replace(/^\s*[\w-]+: [^{}]*;$/gm, (declaration) => declaration.replace(/(\d)[dsl]?v([wh])\b/g, "$1cq$2"));
}

/**
 * Bun bundles the editor on its first request and puts the working directory into the script and style URLs, which
 * gives a blank page from a folder outside the checkout. The `open-design` executable has the editor bundled already.
 */
function enterCheckout() {
	const checkout = join(import.meta.dir, "../..");
	if (existsSync(join(checkout, "src/editor/index.html"))) process.chdir(checkout);
}

export async function startServer(options: ServerOptions) {
	const root = resolve(options.root);
	const config = readConfig(root);
	/** The text of each page, by page name. */
	const texts = new Map<string, string>();
	/** The text of each comments file, by page name. */
	const comments = new Map<string, string>();
	/** The modification time of each file that the server last read or wrote, by file name. */
	const modifiedTimes = new Map<string, number>();
	const pageFile = (name: string) => `${name}${PAGE_SUFFIX}`;
	const commentsFile = (name: string) => `${name}${COMMENTS_SUFFIX}`;
	const rememberModifiedTime = (file: string) => modifiedTimes.set(file, statSync(join(root, file)).mtimeMs);
	/** The text of a file whose modification time changed since the server last read it, else null. */
	const readIfChanged = (file: string): string | null => {
		let modifiedTime: number;
		try {
			modifiedTime = statSync(join(root, file)).mtimeMs;
		} catch {
			return null;
		}
		if (modifiedTimes.get(file) === modifiedTime) return null;
		modifiedTimes.set(file, modifiedTime);
		return readFileSync(join(root, file), "utf8");
	};
	for (const file of readdirSync(root)) {
		if (file.endsWith(PAGE_SUFFIX)) {
			const text = readIfChanged(file);
			if (text !== null) texts.set(pageName(file), text);
		} else if (file.endsWith(COMMENTS_SUFFIX)) {
			const text = readIfChanged(file);
			if (text !== null) comments.set(file.slice(0, -COMMENTS_SUFFIX.length), text);
		}
	}

	const pages = new Map([...texts].map(([name, text]) => [name, loadPage(name, text)]));
	let currentProject = buildProject([...pages.values()]);
	const project = () => currentProject;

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
	await makeCompiler(systemCss(currentProject.system));

	let css = "";
	// Starts at the start time, so that a cached /api/css?v= from an earlier run is never reused.
	let cssVersion = Date.now();
	/** Tailwind keeps each class that it was given, so a build adds the classes of `contents` to the CSS. */
	const buildCss = (contents: string[]): boolean => {
		const next = compiler.build(contents);
		if (next === css) return false;
		css = next;
		cssVersion++;
		return true;
	};
	const sockets = new Set<ServerWebSocket<unknown>>();
	const broadcast = (message: ServerMessage) => {
		const text = JSON.stringify(message);
		for (const socket of sockets) socket.send(text);
	};
	const broadcastCss = () => broadcast({ type: "css", version: cssVersion, error: cssError });

	/** The keys of the frames and component sets whose rendered HTML the compiler has, for the components in `scannedComponents`. */
	let scannedFrames = new Set<string>();
	let scannedComponents = "";
	let scanRun = 0;
	let framesScanned = Promise.resolve();
	/**
	 * A rendered frame can have a class that no file has, from a {{prop}} value. Rendering every frame of a large folder
	 * takes seconds, so this scans the frames that changed in short slices after the CSS of the files is served.
	 */
	const scanRenderedFrames = (): Promise<void> => {
		const run = ++scanRun;
		const scannedProject = currentProject;
		framesScanned = (async () => {
			const components = componentsSource(scannedProject);
			if (components !== scannedComponents) {
				scannedFrames = new Set();
				scannedComponents = components;
			}
			const renders = [
				...scannedProject.pages.flatMap((page) => page.frames.map((frame) => ({ key: `${page.name}\n${page.text.slice(frame.node.start, frame.node.end)}`, render: () => renderFrameHtml(scannedProject, frame) }))),
				...[...scannedProject.components.keys()].map((name) => ({ key: `component:${name}`, render: () => renderComponentHtml(scannedProject, name) })),
			];
			const waiting = renders.filter((entry) => !scannedFrames.has(entry.key));
			let index = 0;
			while (index < waiting.length) {
				await Bun.sleep(0);
				if (run !== scanRun) return;
				const sliceEnd = performance.now() + 20;
				const rendered: string[] = [];
				for (; index < waiting.length && performance.now() < sliceEnd; index++) {
					rendered.push(waiting[index].render());
					scannedFrames.add(waiting[index].key);
				}
				if (buildCss(rendered)) broadcastCss();
			}
			scannedFrames = new Set(renders.map((entry) => entry.key));
		})();
		return framesScanned;
	};

	let building = Promise.resolve();
	const rebuildCss = (): Promise<void> => {
		building = building.then(async () => {
			const extra = systemCss(currentProject.system);
			if (extra !== compilerExtra) {
				await makeCompiler(extra);
				scannedFrames = new Set();
			}
			const textStyleClasses = currentProject.system.textStyles.map((textStyle) => `type-${textStyle.name}`).join(" ");
			if (buildCss([...texts.values(), textStyleClasses])) broadcastCss();
			scanRenderedFrames();
		});
		return building;
	};
	await rebuildCss();

	const pageChanged = (name: string, text: string | null) => {
		if (text === null) {
			if (!texts.delete(name)) return;
			pages.delete(name);
			broadcast({ type: "remove", name });
		} else {
			if (texts.get(name) === text) return;
			texts.set(name, text);
			pages.set(name, loadPage(name, text));
			broadcast({ type: "page", name, text });
		}
		currentProject = buildProject([...pages.values()]);
		rebuildCss();
	};

	const commentsChanged = (name: string, text: string | null) => {
		if (text === null ? !comments.delete(name) : comments.get(name) === text) return;
		if (text !== null) comments.set(name, text);
		broadcast({ type: "comments", name, text });
	};

	/** Reads every file whose modification time changed. fs.watch on macOS misses renames (sed -i), so this also runs on a timer. */
	const rescan = () => {
		const seenPages = new Set<string>();
		const seenComments = new Set<string>();
		for (const file of readdirSync(root)) {
			if (file.endsWith(COMMENTS_SUFFIX)) {
				const name = file.slice(0, -COMMENTS_SUFFIX.length);
				seenComments.add(name);
				const text = readIfChanged(file);
				if (text !== null) commentsChanged(name, text);
			} else if (file.endsWith(PAGE_SUFFIX)) {
				const name = pageName(file);
				seenPages.add(name);
				const text = readIfChanged(file);
				if (text !== null) pageChanged(name, text);
			}
		}
		for (const name of [...texts.keys()]) {
			if (!seenPages.has(name)) {
				modifiedTimes.delete(pageFile(name));
				pageChanged(name, null);
			}
		}
		for (const name of [...comments.keys()]) {
			if (!seenComments.has(name)) {
				modifiedTimes.delete(commentsFile(name));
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

	enterCheckout();
	const host = options.host ?? "127.0.0.1";
	const server = Bun.serve({
		// The server has no login, so other devices reach it only when the user names a host.
		hostname: host,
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
			// Each frame is an iframe that loads this CSS. The current version can be cached, so the browser fetches it once.
			"/api/css": (request) => {
				const { searchParams } = new URL(request.url);
				const current = searchParams.get("v") === String(cssVersion);
				const body = searchParams.has("frameUnits") ? containerCss(css) : css;
				return new Response(body, { headers: { "content-type": "text/css", "cache-control": current ? "private, max-age=31536000, immutable" : "no-store" } });
			},
			"/api/frame-shell": () => new Response(frameDocument("", cssVersion), { headers: { "content-type": "text/html" } }),
			"/api/page/:name": {
				PUT: async (request) => {
					const name = request.params.name;
					if (!PAGE_NAME.test(name)) return new Response("bad page name", { status: 400 });
					const text = await request.text();
					writeFileSync(join(root, pageFile(name)), text);
					rememberModifiedTime(pageFile(name));
					pageChanged(name, text);
					return Response.json({ ok: true, cssVersion });
				},
			},
			"/api/comments/:name": {
				PUT: async (request) => {
					const name = request.params.name;
					if (!PAGE_NAME.test(name)) return new Response("bad page name", { status: 400 });
					const text = await request.text();
					const file = commentsFile(name);
					if (text.trim() === "") {
						if (existsSync(join(root, file))) unlinkSync(join(root, file));
						modifiedTimes.delete(file);
						commentsChanged(name, null);
					} else {
						writeFileSync(join(root, file), text);
						rememberModifiedTime(file);
						commentsChanged(name, text);
					}
					return Response.json({ ok: true });
				},
			},
			"/api/page/:name/rename": {
				POST: async (request) => {
					const name = request.params.name;
					const to = stringField(await request.json(), "to") ?? "";
					const text = texts.get(name);
					if (!PAGE_NAME.test(to) || text === undefined) return new Response("bad page name", { status: 400 });
					if (texts.has(to) || existsSync(join(root, pageFile(to)))) return new Response(`a page ${to} exists`, { status: 409 });
					renameSync(join(root, pageFile(name)), join(root, pageFile(to)));
					modifiedTimes.delete(pageFile(name));
					rememberModifiedTime(pageFile(to));
					pageChanged(name, null);
					pageChanged(to, text);
					const pageComments = comments.get(name);
					if (pageComments !== undefined && existsSync(join(root, commentsFile(name)))) {
						renameSync(join(root, commentsFile(name)), join(root, commentsFile(to)));
						modifiedTimes.delete(commentsFile(name));
						rememberModifiedTime(commentsFile(to));
						commentsChanged(name, null);
						commentsChanged(to, pageComments);
					}
					return Response.json({ ok: true });
				},
			},
			"/api/page/:name/delete": {
				POST: (request) => {
					const name = request.params.name;
					if (!texts.has(name)) return new Response("no such page", { status: 404 });
					unlinkSync(join(root, pageFile(name)));
					modifiedTimes.delete(pageFile(name));
					pageChanged(name, null);
					if (existsSync(join(root, commentsFile(name)))) {
						unlinkSync(join(root, commentsFile(name)));
						modifiedTimes.delete(commentsFile(name));
						commentsChanged(name, null);
					}
					return Response.json({ ok: true });
				},
			},
			"/api/colors": () => {
				const system = project().system;
				const firstModeValue = (variable: Variable) => Object.values(variable.values)[0] ?? "";
				return Response.json(colorTokens(config.css, colorVariables(system).map((variable) => ({ name: variable.name, value: firstModeValue(variable) }))));
			},
			"/api/system/import": {
				POST: () => {
					if (!config.css) return new Response("design.config.json has no css", { status: 400 });
					return new Response(importSystemFromCss(config.css));
				},
			},
			"/frame": (request) => {
				const key = new URL(request.url).searchParams.get("key") ?? "";
				const currentProject = project();
				const frame = findFrame(currentProject, key);
				const body = frame
					? renderFrameHtml(currentProject, frame)
					: key.startsWith("component:")
						? renderComponentHtml(currentProject, key.slice("component:".length))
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
		// `0.0.0.0` listens on every address, so it is not one that a browser can open.
		url: `http://${host === "127.0.0.1" || host === "0.0.0.0" ? "localhost" : host}:${server.port}`,
		project,
		/** Resolves when the CSS has the classes of every rendered frame, not only those of the files. */
		framesScanned: () => framesScanned,
		stop: () => {
			watcher?.close();
			if (poll) clearInterval(poll);
			server.stop(true);
		},
	};
}

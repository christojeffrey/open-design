import { userInfo } from "node:os";
import { componentNameFromKey } from "../core/frames";
import { PAGE_NAME_PATTERN, type Project, findFrame, renderComponentHtml, renderFrameHtml } from "../core/project";
import type { ProjectResponse } from "../core/protocol";
import { SYSTEM_PAGE, systemColorTokens } from "../core/tokens";
import { DESIGN_FILE_SUFFIX, type DesignConfig } from "./config";
import { containerCss } from "./css";
import type { DesignFolder } from "./design-folder";
import { colorTokens, importSystemFromCss } from "./import-tokens";
import type { Stylesheet } from "./stylesheet";
import { stringField } from "./utils";

const FRAME_STYLE = "html,body{margin:0;padding:0;overflow:hidden;background:transparent;min-width:0;min-height:0;width:auto;height:auto}";

export function projectResponse(config: DesignConfig, folder: DesignFolder, stylesheet: Stylesheet): Response {
	const project: ProjectResponse = {
		root: folder.path,
		css: config.css,
		cssError: stylesheet.error(),
		cssVersion: stylesheet.version(),
		system: SYSTEM_PAGE,
		author: userInfo().username,
		pages: folder.pageTexts(),
		comments: folder.commentTexts(),
	};
	return Response.json(project);
}

/** A URL with the current version can be cached: new CSS gets a new version. */
export function cssResponse(request: Request, stylesheet: Stylesheet): Response {
	const { searchParams } = new URL(request.url);
	const cssVersion = stylesheet.version();
	const currentVersion = String(cssVersion);
	const isCurrentVersion = searchParams.get("v") === currentVersion;
	const css = stylesheet.css();
	const body = searchParams.has("frameUnits") ? containerCss(css) : css;
	return new Response(body, { headers: { "content-type": "text/css", "cache-control": isCurrentVersion ? "private, max-age=31536000, immutable" : "no-store" } });
}

export function frameShellResponse(stylesheet: Stylesheet): Response {
	const cssVersion = stylesheet.version();
	return htmlResponse("", cssVersion);
}

export async function savePageResponse(pageName: string, request: Request, folder: DesignFolder, stylesheet: Stylesheet): Promise<Response> {
	if (!PAGE_NAME_PATTERN.test(pageName)) return badPageNameResponse();
	const text = await request.text();
	folder.savePage(pageName, text);
	const cssVersion = stylesheet.version();
	return Response.json({ ok: true, cssVersion });
}

export async function saveCommentsResponse(pageName: string, request: Request, folder: DesignFolder): Promise<Response> {
	if (!PAGE_NAME_PATTERN.test(pageName)) return badPageNameResponse();
	const text = await request.text();
	folder.saveComments(pageName, text);
	return Response.json({ ok: true });
}

export async function renamePageResponse(pageName: string, request: Request, folder: DesignFolder): Promise<Response> {
	const body: unknown = await request.json();
	const newPageName = stringField(body, "to") ?? "";
	const outcome = folder.renamePage(pageName, newPageName);
	if (outcome === "bad name") return badPageNameResponse();
	if (outcome === "name taken") return new Response(`a page ${newPageName} exists`, { status: 409 });
	return Response.json({ ok: true });
}

export function deletePageResponse(pageName: string, folder: DesignFolder): Response {
	if (!folder.deletePage(pageName)) return new Response("no such page", { status: 404 });
	return Response.json({ ok: true });
}

export function colorTokensResponse(config: DesignConfig, folder: DesignFolder): Response {
	const { system } = folder.project();
	const systemColors = systemColorTokens(system);
	const tokens = colorTokens(config.css, systemColors);
	return Response.json(tokens);
}

export function importSystemResponse(config: DesignConfig): Response {
	if (!config.css) return new Response(`the ${DESIGN_FILE_SUFFIX} file has no css`, { status: 400 });
	const systemPageText = importSystemFromCss(config.css);
	return new Response(systemPageText);
}

export function frameResponse(request: Request, folder: DesignFolder, stylesheet: Stylesheet): Response {
	const key = new URL(request.url).searchParams.get("key") ?? "";
	const project = folder.project();
	const frame = findFrame(project, key);
	const body = frame ? renderFrameHtml(project, frame) : componentHtml(project, key);
	if (!body) return new Response(`no frame ${key}`, { status: 404 });
	const mode = frame ? (/\bdata-theme="([\w-]+)"/.exec(body)?.[1] ?? "") : "";
	const cssVersion = stylesheet.version();
	return htmlResponse(body, cssVersion, mode);
}

export function assetResponse(request: Request, stylesheet: Stylesheet): Response {
	const url = new URL(request.url);
	if (url.pathname.startsWith("/asset/")) {
		const encodedPath = url.pathname.slice("/asset".length);
		const requestedPath = decodeURIComponent(encodedPath);
		const path = stylesheet.assetPath(requestedPath);
		if (path) {
			const file = Bun.file(path);
			return new Response(file);
		}
	}
	return new Response("not found", { status: 404 });
}

function badPageNameResponse(): Response {
	return new Response("bad page name", { status: 400 });
}

function componentHtml(project: Project, key: string): string {
	const componentName = componentNameFromKey(key);
	return componentName === null ? "" : renderComponentHtml(project, componentName);
}

function htmlResponse(body: string, cssVersion: number, mode = ""): Response {
	const document = `<!doctype html><html class="${mode}"><head><meta charset="utf-8"><link rel="stylesheet" href="/api/css?v=${cssVersion}"><style>${FRAME_STYLE}</style></head><body>${body}</body></html>`;
	return new Response(document, { headers: { "content-type": "text/html" } });
}

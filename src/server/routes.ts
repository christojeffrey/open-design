import { userInfo } from "node:os";
import { isAbsolute, resolve } from "node:path";
import { componentNameFromKey } from "../core/frames";
import { PAGE_NAME_PATTERN, type Project, findFrame, renderComponentHtml, renderFrameHtml } from "../core/project";
import type { CheckoutResponse, OpenFolderResponse, ProjectResponse } from "../core/protocol";
import { SYSTEM_PAGE, systemColorTokens } from "../core/tokens";
import { errorMessage } from "../core/utils";
import { findCheckout } from "./checkout";
import type { DesignConfig } from "./config";
import { containerCss } from "./css";
import type { DesignFolder } from "./design-folder";
import { colorTokens, importSystemFromCss } from "./import-tokens";
import type { OpenFolder } from "./open-folders";
import type { Stylesheet } from "./stylesheet";
import { expandHome, stringField } from "./utils";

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
	return htmlResponse("", `css?v=${cssVersion}`);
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
	if (!config.css) return new Response("design.config.json has no css", { status: 400 });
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
	return htmlResponse(body, `api/css?v=${cssVersion}`, mode);
}

export function assetResponse(request: Request, stylesheet: Stylesheet): Response {
	const { pathname } = new URL(request.url);
	const encodedPath = pathname.replace(/^\/[^/]+\/asset/, "");
	const requestedPath = decodeURIComponent(encodedPath);
	const path = stylesheet.assetPath(requestedPath);
	if (!path) return notFoundResponse();
	const file = Bun.file(path);
	return new Response(file);
}

export function checkoutResponse(): Response {
	const response: CheckoutResponse = { checkout: findCheckout() };
	return Response.json(response);
}

export async function openFolderResponse(request: Request, openFolder: (folderPath: string) => Promise<OpenFolder>): Promise<Response> {
	const body: unknown = await request.json();
	const typedPath = stringField(body, "path") ?? "";
	const folderPath = expandHome(typedPath);
	if (!isAbsolute(folderPath)) return openFolderErrorResponse("Enter the full path, from / or ~");
	try {
		const { name } = await openFolder(resolve(folderPath));
		const response: OpenFolderResponse = { name };
		return Response.json(response);
	} catch (error) {
		return openFolderErrorResponse(errorMessage(error));
	}
}

export function notFoundResponse(): Response {
	return new Response("not found", { status: 404 });
}

function openFolderErrorResponse(error: string): Response {
	const response: OpenFolderResponse = { error };
	return Response.json(response, { status: 400 });
}

function badPageNameResponse(): Response {
	return new Response("bad page name", { status: 400 });
}

function componentHtml(project: Project, key: string): string {
	const componentName = componentNameFromKey(key);
	return componentName === null ? "" : renderComponentHtml(project, componentName);
}

/** `cssHref` is relative to the URL of the page. */
function htmlResponse(body: string, cssHref: string, mode = ""): Response {
	const document = `<!doctype html><html class="${mode}"><head><meta charset="utf-8"><link rel="stylesheet" href="${cssHref}"><style>${FRAME_STYLE}</style></head><body>${body}</body></html>`;
	return new Response(document, { headers: { "content-type": "text/html" } });
}

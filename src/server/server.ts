import type { BunRequest, ServerWebSocket } from "bun";
import type { FolderTab, TabsMessage } from "../core/protocol";
import editor from "../editor/index.html";
import tabs from "../tabs/index.html";
import { enterCheckout } from "./checkout";
import { type OpenFolder, createOpenFolders } from "./open-folders";
import {
	assetResponse,
	checkoutResponse,
	colorTokensResponse,
	cssResponse,
	deletePageResponse,
	frameResponse,
	frameShellResponse,
	importSystemResponse,
	notFoundResponse,
	openFolderResponse,
	projectResponse,
	renamePageResponse,
	saveCommentsResponse,
	savePageResponse,
} from "./routes";
import type { ServerOptions, SocketData } from "./server.types";

/** The server has no login, so only this machine can reach it. */
const THIS_MACHINE = "127.0.0.1";
const THIS_MACHINE_NAMES = ["localhost", THIS_MACHINE];

/** Fixed, so that the terminal command finds the app. */
export const APP_PORT = 4400;

export async function startServer({ port, watchFiles = true, onFoldersChange, onFolderOpened, onPickFolder }: ServerOptions) {
	const tabSockets: SocketData["sockets"] = new Set();
	const folderTabs = () => openFolders.all().map(({ name, designFolder }): FolderTab => ({ name, path: designFolder.path }));
	const tabsText = () => {
		const tabsMessage: TabsMessage = { folders: folderTabs(), canPickFolder: onPickFolder !== undefined };
		return JSON.stringify(tabsMessage);
	};
	const openFolders = createOpenFolders({
		watchFiles,
		onChange: () => {
			const text = tabsText();
			for (const socket of tabSockets) socket.send(text);
			onFoldersChange?.(folderTabs());
		},
	});
	const openFolder = async (folderPath: string) => {
		const folder = await openFolders.open(folderPath);
		onFolderOpened?.(folder.name);
		return folder;
	};
	const pickFolderResponse = () => {
		onPickFolder?.();
		return Response.json({ ok: true });
	};
	const inFolder =
		<TPath extends string>(respond: (folder: OpenFolder, request: BunRequest<TPath>) => Response | Promise<Response>) =>
		(request: BunRequest<TPath>) => {
			const [, folderName] = new URL(request.url).pathname.split("/");
			const folder = openFolders.find(folderName);
			const isAllowed = request.method === "GET" ? isAddressedToLocalName(request) : isFromOwnPage(request);
			return folder && isAllowed ? respond(folder, request) : notFoundResponse();
		};

	enterCheckout();
	const server = Bun.serve<SocketData>({
		hostname: THIS_MACHINE,
		port,
		development: { hmr: false, console: false },
		routes: {
			"/": tabs,
			"/folders": {
				POST: (request: Request) => (isFromOwnPage(request) ? openFolderResponse(request, openFolder) : notFoundResponse()),
			},
			"/pick-folder": {
				POST: (request: Request) => (isFromOwnPage(request) ? pickFolderResponse() : notFoundResponse()),
			},
			"/checkout": (request: Request) => (isAddressedToLocalName(request) ? checkoutResponse() : notFoundResponse()),
			"/:folder/": tabs,
			"/:folder/editor": editor,
			"/:folder/api/close": {
				POST: inFolder((folder) => {
					openFolders.close(folder.name);
					return Response.json({ ok: true });
				}),
			},
			"/:folder/api/project": inFolder(({ config, designFolder, stylesheet }) => projectResponse(config, designFolder, stylesheet)),
			"/:folder/api/css": inFolder(({ stylesheet }, request) => cssResponse(request, stylesheet)),
			"/:folder/api/frame-shell": inFolder(({ stylesheet }) => frameShellResponse(stylesheet)),
			"/:folder/api/page/:name": {
				PUT: inFolder<"/:folder/api/page/:name">(({ designFolder, stylesheet }, request) => savePageResponse(request.params.name, request, designFolder, stylesheet)),
			},
			"/:folder/api/comments/:name": {
				PUT: inFolder<"/:folder/api/comments/:name">(({ designFolder }, request) => saveCommentsResponse(request.params.name, request, designFolder)),
			},
			"/:folder/api/page/:name/rename": {
				POST: inFolder<"/:folder/api/page/:name/rename">(({ designFolder }, request) => renamePageResponse(request.params.name, request, designFolder)),
			},
			"/:folder/api/page/:name/delete": {
				POST: inFolder<"/:folder/api/page/:name/delete">(({ designFolder }, request) => deletePageResponse(request.params.name, designFolder)),
			},
			"/:folder/api/colors": inFolder(({ config, designFolder }) => colorTokensResponse(config, designFolder)),
			"/:folder/api/system/import": {
				POST: inFolder(({ config }) => importSystemResponse(config)),
			},
			"/:folder/frame": inFolder(({ designFolder, stylesheet }, request) => frameResponse(request, designFolder, stylesheet)),
			"/:folder/asset/*": inFolder(({ stylesheet }, request) => assetResponse(request, stylesheet)),
		},
		fetch(request, server) {
			const { pathname } = new URL(request.url);
			const [, folderName] = pathname.split("/");
			const folder = openFolders.find(folderName);
			if (folder && pathname === `/${folder.name}`) return Response.redirect(`/${folder.name}/`);
			const folderSockets = pathname === `/${folder?.name}/ws` ? folder?.sockets : undefined;
			const sockets = pathname === "/ws" ? tabSockets : folderSockets;
			if (sockets && isFromOwnPage(request) && server.upgrade(request, { data: { sockets } })) return;
			return notFoundResponse();
		},
		websocket: {
			open: (socket: ServerWebSocket<SocketData>) => {
				socket.data.sockets.add(socket);
				if (socket.data.sockets === tabSockets) socket.send(tabsText());
			},
			close: (socket: ServerWebSocket<SocketData>) => void socket.data.sockets.delete(socket),
			message: () => {},
		},
	});
	const stop = () => {
		for (const folder of openFolders.all()) folder.stopWatching();
		const closeActiveConnections = true;
		server.stop(closeActiveConnections);
	};
	return { url: `http://localhost:${server.port}`, port: server.port ?? port, openFolder, stop };
}

/** A server for one folder that only this process uses, to draw its frames. */
export async function serveFolder(folderPath: string) {
	const { url, openFolder, stop } = await startServer({ port: 0, watchFiles: false });
	try {
		const { name, designFolder, stylesheet } = await openFolder(folderPath);
		return { url: `${url}/${name}`, project: designFolder.project, framesScanned: stylesheet.framesScanned, stop };
	} catch (error) {
		stop();
		throw error;
	}
}

/** Another website in the same browser can send requests to this machine too, and the CSS of a folder can run code. */
function isFromOwnPage(request: Request): boolean {
	const origin = request.headers.get("origin");
	const isOwnOrigin = origin === null || URL.parse(origin)?.host === request.headers.get("host");
	return isOwnOrigin && isAddressedToLocalName(request);
}

/** Another website can point its own domain name at this machine, and its requests then look like those of our page. */
function isAddressedToLocalName(request: Request): boolean {
	const host = request.headers.get("host");
	const hostname = URL.parse(`http://${host}`)?.hostname ?? "";
	return THIS_MACHINE_NAMES.includes(hostname);
}

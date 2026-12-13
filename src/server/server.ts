import { resolve } from "node:path";
import type { ServerWebSocket } from "bun";
import type { ServerMessage } from "../core/protocol";
import editor from "../editor/index.html";
import { enterCheckout } from "./checkout";
import { readDesignConfig } from "./config";
import { openDesignFolder } from "./design-folder";
import {
	assetResponse,
	colorTokensResponse,
	cssResponse,
	deletePageResponse,
	frameResponse,
	frameShellResponse,
	importSystemResponse,
	projectResponse,
	renamePageResponse,
	saveCommentsResponse,
	savePageResponse,
} from "./routes";
import type { ServerOptions } from "./server.types";
import { createStylesheet } from "./stylesheet";

export async function startServer(options: ServerOptions) {
	const folderPath = resolve(options.folderPath);
	const config = readDesignConfig(folderPath);
	const sockets = new Set<ServerWebSocket<unknown>>();
	const broadcast = (serverMessage: ServerMessage) => {
		const text = JSON.stringify(serverMessage);
		for (const socket of sockets) socket.send(text);
	};
	const folder = openDesignFolder(folderPath, (serverMessage) => {
		broadcast(serverMessage);
		if (serverMessage.type !== "comments") stylesheet.rebuild();
	});
	const stylesheet = await createStylesheet(config.css, folder, (version, error) => broadcast({ type: "css", version, error }));
	const stopWatching = options.watchFiles !== false ? folder.startWatching() : null;

	enterCheckout();
	const host = options.host ?? "127.0.0.1";
	const server = Bun.serve({
		// The server has no login, so other devices reach it only when the user names a host.
		hostname: host,
		port: options.port,
		development: { hmr: false, console: false },
		routes: {
			"/": editor,
			"/api/project": () => projectResponse(config, folder, stylesheet),
			"/api/css": (request) => cssResponse(request, stylesheet),
			"/api/frame-shell": () => frameShellResponse(stylesheet),
			"/api/page/:name": {
				PUT: (request) => savePageResponse(request.params.name, request, folder, stylesheet),
			},
			"/api/comments/:name": {
				PUT: (request) => saveCommentsResponse(request.params.name, request, folder),
			},
			"/api/page/:name/rename": {
				POST: (request) => renamePageResponse(request.params.name, request, folder),
			},
			"/api/page/:name/delete": {
				POST: (request) => deletePageResponse(request.params.name, folder),
			},
			"/api/colors": () => colorTokensResponse(config, folder),
			"/api/system/import": {
				POST: () => importSystemResponse(config),
			},
			"/frame": (request) => frameResponse(request, folder, stylesheet),
		},
		fetch(request, server) {
			const url = new URL(request.url);
			if (url.pathname === "/ws" && server.upgrade(request)) return;
			return assetResponse(request, stylesheet);
		},
		websocket: {
			open: (socket) => void sockets.add(socket),
			close: (socket) => void sockets.delete(socket),
			message: () => {},
		},
	});

	const urlHost = host === "127.0.0.1" || host === "0.0.0.0" ? "localhost" : host;
	return {
		// `0.0.0.0` listens on every address, so it is not one that a browser can open.
		url: `http://${urlHost}:${server.port}`,
		project: folder.project,
		framesScanned: stylesheet.framesScanned,
		stop: () => {
			stopWatching?.();
			const closeActiveConnections = true;
			server.stop(closeActiveConnections);
		},
	};
}

import { existsSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, join, sep } from "node:path";
import type { ServerWebSocket } from "bun";
import type { ServerMessage } from "../core/protocol";
import { firstFreeSuffix } from "../core/utils";
import { type DesignConfig, readDesignConfig } from "./config";
import { type DesignFolder, openDesignFolder } from "./design-folder";
import { type Stylesheet, createStylesheet } from "./stylesheet";
import type { SocketData } from "./server.types";

export type OpenFolder = {
	/** The first part of the folder's URL. */
	name: string;
	config: DesignConfig;
	designFolder: DesignFolder;
	stylesheet: Stylesheet;
	sockets: Set<ServerWebSocket<SocketData>>;
	stopWatching: () => void;
};

type OpenFoldersOptions = { watchFiles: boolean; onChange: () => void };

export function createOpenFolders({ watchFiles, onChange }: OpenFoldersOptions) {
	const foldersByName = new Map<string, OpenFolder>();

	const close = (name: string) => {
		const folder = foldersByName.get(name);
		if (!folder) return;
		foldersByName.delete(name);
		folder.stopWatching();
		for (const socket of folder.sockets) socket.close();
		onChange();
	};

	const openOrReuseFolder = async (givenPath: string): Promise<OpenFolder> => {
		if (!isFolder(givenPath)) throw new Error(`There is no folder ${givenPath}`);
		// A link, or other capitals on a Mac, can give one folder two paths.
		const folderPath = realpathSync.native(givenPath);
		const alreadyOpenFolder = [...foldersByName.values()].find((folder) => folder.designFolder.path === folderPath);
		if (alreadyOpenFolder) return alreadyOpenFolder;
		const folder = await loadFolder(folderPath);
		foldersByName.set(folder.name, folder);
		onChange();
		return folder;
	};

	const loadFolder = async (folderPath: string): Promise<OpenFolder> => {
		const name = findFreeFolderName(folderPath, (candidate) => foldersByName.has(candidate));
		const config = readDesignConfig(folderPath);
		const sockets: OpenFolder["sockets"] = new Set();
		const broadcast = (serverMessage: ServerMessage) => {
			const text = JSON.stringify(serverMessage);
			for (const socket of sockets) socket.send(text);
		};
		const designFolder = openDesignFolder(folderPath, (serverMessage) => {
			broadcast(serverMessage);
			if (serverMessage.type !== "comments") stylesheet.rebuild();
		});
		const stylesheet = await createStylesheet(config.css, designFolder, (version, error) => broadcast({ type: "css", version, error }));
		const stopWatching = watchFiles ? designFolder.startWatching(() => close(name)) : () => {};
		return { name, config, designFolder, stylesheet, sockets, stopWatching };
	};

	let previousOpening: Promise<unknown> = Promise.resolve();
	return {
		all: () => [...foldersByName.values()],
		find: (name: string) => foldersByName.get(name),
		/** One at a time, so that two folders never get one name. A folder that is open already stays as it is. */
		open(folderPath: string): Promise<OpenFolder> {
			const opening = previousOpening.then(() => openOrReuseFolder(folderPath));
			previousOpening = opening.catch(() => {});
			return opening;
		},
		close,
	};
}

/**
 * Many design folders have the same name, such as `design`, so the repository names the folder.
 * When that name is taken, the end of the path does, one more part at a time.
 */
function findFreeFolderName(folderPath: string, isTaken: (name: string) => boolean): string {
	const repositoryPath = findRepositoryPath(folderPath) ?? folderPath;
	const repositoryName = urlName(basename(repositoryPath));
	if (!isTaken(repositoryName)) return repositoryName;
	const pathParts = folderPath.split(sep).filter(Boolean);
	const pathEnds = pathParts.map((_, index) => urlName(pathParts.slice(-index - 1).join("-")));
	const freePathEnd = pathEnds.slice(1).find((pathEnd) => !isTaken(pathEnd));
	return freePathEnd ?? `${repositoryName}-${firstFreeSuffix(2, (suffix) => isTaken(`${repositoryName}-${suffix}`))}`;
}

function findRepositoryPath(folderPath: string): string | null {
	const gitPath = join(folderPath, ".git");
	if (existsSync(gitPath)) return folderPath;
	const parentPath = dirname(folderPath);
	return parentPath === folderPath ? null : findRepositoryPath(parentPath);
}

function urlName(text: string): string {
	return text.replace(/[^\w.-]+/g, "-");
}

function isFolder(path: string): boolean {
	return existsSync(path) && statSync(path).isDirectory();
}

import type { ServerWebSocket } from "bun";
import type { FolderTab } from "../core/protocol";

export type ServerOptions = {
	port: number;
	watchFiles?: boolean;
	onFoldersChange?: (folders: FolderTab[]) => void;
	onFolderOpened?: (folderName: string) => void;
	/** Given when the app can show its folder picker. */
	onPickFolder?: () => void;
};

/** The set that a socket is in while it is open: the sockets of one folder, or those of the tab bar. */
export type SocketData = { sockets: Set<ServerWebSocket<SocketData>> };

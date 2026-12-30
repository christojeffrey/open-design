export type NamedText = { name: string; text: string };

export type ProjectResponse = {
	root: string;
	css: string | null;
	cssError: string | null;
	cssVersion: number;
	system: string;
	author: string;
	pages: NamedText[];
	comments: NamedText[];
};

export type ServerMessage =
	| { type: "page"; name: string; text: string }
	| { type: "remove"; name: string }
	| { type: "comments"; name: string; text: string | null }
	| { type: "css"; version: number; error: string | null };

export type FolderTab = { name: string; path: string };

/** `canPickFolder` is true when the server runs inside the app, which has a folder picker. */
export type TabsMessage = { folders: FolderTab[]; canPickFolder: boolean };

/** `open-design app-server` prints these, one per line, for the app (src-tauri/src/server.rs). */
export type AppServerMessage = { type: "folders"; folders: FolderTab[] } | { type: "folder-opened"; name: string } | { type: "pick-folder" };

export type OpenFolderRequest = { path: string };

export type OpenFolderResponse = { name: string } | { error: string };

/** The checkout of open-design whose code the server runs. Null for the app. */
export type CheckoutResponse = { checkout: string | null };

declare global {
	interface Window {
		/** The editor sets it, for the tabs page to call before it closes the folder. False when a file is still not saved. */
		saveOpenEdits?: () => Promise<boolean>;
	}
}

export const EDITOR_HASH_MESSAGE = "open-design-hash";

/** The app's menu sends these to the tabs page (src-tauri/src/lib.rs). The first one has the folder name in `detail`. */
export const SHOW_FOLDER_EVENT = "open-design-show-folder";
export const CLOSE_SHOWN_FOLDER_EVENT = "open-design-close-shown-folder";

import type { AppServerMessage } from "../core/protocol";
import { APP_PORT, startServer } from "../server/server";
import { isPortTaken } from "../server/utils";

/** Prints the open folders at the start and after each change, and what the app must show. */
export async function runAppServer(port = APP_PORT): Promise<void> {
	const print = (message: AppServerMessage) => console.log(JSON.stringify(message));
	try {
		await startServer({
			port,
			onFoldersChange: (folders) => print({ type: "folders", folders }),
			onFolderOpened: (name) => print({ type: "folder-opened", name }),
			onPickFolder: () => print({ type: "pick-folder" }),
		});
	} catch (error) {
		if (!isPortTaken(error)) throw error;
		console.error(`Another program uses port ${port}. Close it, then try again.`);
		process.exit(1);
	}
	print({ type: "folders", folders: [] });
	// The app holds stdin open, so its end means that the app is gone. A server left behind would keep the port.
	await Bun.stdin.text();
	process.exit(0);
}

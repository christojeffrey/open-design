import { realpathSync } from "node:fs";
import type { OpenFolderResponse } from "../core/protocol";
import { findCheckout } from "../server/checkout";
import { findDevServerPort } from "../server/dev-server";
import { openFolderInRunningServer } from "../server/join-server";
import { APP_PORT } from "../server/server";

const APP_START_TIMEOUT_MILLIS = 30_000;

export async function openFolder(folderPath: string, portFlag: number | undefined): Promise<void> {
	if (portFlag) return openFolderInServer(folderPath, portFlag);
	const checkout = findCheckout();
	if (!checkout) return openFolderInApp(folderPath);
	const devServerPort = await findDevServerPort(checkout);
	if (!devServerPort) return fail("Nothing runs from this checkout. Run `bun run dev` first.");
	return openFolderInServer(folderPath, devServerPort);
}

async function openFolderInServer(folderPath: string, port: number): Promise<void> {
	const opened = await openFolderInRunningServer(port, { path: folderPath });
	if (!opened) return fail(`No open-design server answers on port ${port}.`);
	if ("error" in opened) return fail(opened.error);
	console.log(`Opened ${opened.name}: http://localhost:${port}/${opened.name}/`);
}

async function openFolderInApp(folderPath: string): Promise<void> {
	const opened = (await openFolderInRunningServer(APP_PORT, { path: folderPath })) ?? (await startAppAndOpenFolder(folderPath));
	if (!opened) return fail(`The open-design app does not answer. Open the app, and close any other program that uses port ${APP_PORT}. Then run this again.`);
	if ("error" in opened) return fail(opened.error);
	console.log(`Opened ${opened.name} in the app.`);
}

/** Null when this executable is not inside the Mac app, or when the app does not start. */
async function startAppAndOpenFolder(folderPath: string): Promise<OpenFolderResponse | null> {
	// The terminal command is a link into the app.
	const executablePath = realpathSync(process.execPath);
	const [, appPath] = /^(.+\.app)\/Contents\/MacOS\//.exec(executablePath) ?? [];
	if (!appPath) return null;
	// An app that runs already starts its server again when it gets this, if the server stopped.
	Bun.spawnSync(["open", appPath]);
	const deadline = Date.now() + APP_START_TIMEOUT_MILLIS;
	while (Date.now() < deadline) {
		const opened = await openFolderInRunningServer(APP_PORT, { path: folderPath });
		if (opened) return opened;
		await Bun.sleep(200);
	}
	return null;
}

function fail(message: string): never {
	console.error(message);
	process.exit(1);
}

import { startServer } from "../server/server";
import type { ServerOptions } from "../server/server.types";

export async function runDev(serverOptions: ServerOptions): Promise<void> {
	const server = await startServer(serverOptions);
	console.log(`open-design: ${server.url}  (${serverOptions.folderPath})`);
}

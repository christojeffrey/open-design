/**
 * Runs the editor from this checkout, to work on open-design itself: bun scripts/dev.ts [--port <number>]
 *
 * One server for each checkout. Without --port it takes the first free port after the port of the app.
 */
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { findDevServerPort, saveDevServerPort } from "../src/server/dev-server";
import { APP_PORT, startServer } from "../src/server/server";
import { isPortTaken, parsePortFlagOrExit } from "../src/server/utils";

const FIRST_PORT = APP_PORT + 1;
const checkout = resolve(import.meta.dir, "..");
const { values: flags } = parseArgs({ options: { port: { type: "string" } } });

const port = parsePortFlagOrExit(flags.port);

const devServerPort = await findDevServerPort(checkout);
if (devServerPort && port && port !== devServerPort) {
	console.error(`This checkout already runs at http://localhost:${devServerPort}/. Stop that server to use port ${port}.`);
	process.exit(1);
}
if (devServerPort) {
	console.log(`Already running: http://localhost:${devServerPort}/`);
	process.exit(0);
}
const server = port ? await startServerOnPort(port) : await startServerOnFreePort(FIRST_PORT);
saveDevServerPort(checkout, server.port);
console.log(`open-design: ${server.url}/`);

async function startServerOnPort(port: number) {
	try {
		return await startServer({ port });
	} catch (error) {
		if (!isPortTaken(error)) throw error;
		console.error(`Port ${port} is in use. Choose another one, or leave out --port.`);
		process.exit(1);
	}
}

async function startServerOnFreePort(port: number): ReturnType<typeof startServer> {
	try {
		return await startServer({ port });
	} catch (error) {
		if (!isPortTaken(error)) throw error;
		return startServerOnFreePort(port + 1);
	}
}

import { homedir } from "node:os";

export function expandHome(path: string): string {
	const home = homedir();
	return path.replace(/^~(?=\/)/, home);
}

/** Undefined when the flag is not given. */
export function parsePortFlagOrExit(portText: string | undefined): number | undefined {
	if (portText === undefined) return undefined;
	const port = Number(portText);
	if (Number.isInteger(port) && port > 0 && port < 65536) return port;
	console.error(`--port takes a number from 1 to 65535, not "${portText}"`);
	process.exit(2);
}

export function isPortTaken(error: unknown): boolean {
	return stringField(error, "code") === "EADDRINUSE";
}

export function stringField(value: unknown, key: string): string | undefined {
	if (typeof value !== "object" || value === null || !(key in value)) return undefined;
	const field: unknown = Reflect.get(value, key);
	return typeof field === "string" ? field : undefined;
}

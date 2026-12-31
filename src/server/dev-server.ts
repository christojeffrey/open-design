import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stringField } from "./utils";

/** `bun run dev` writes its port here, so that `bun run open` in the same checkout finds it. */
const PORT_FILE = ".dev-port";

export function saveDevServerPort(checkout: string, port: number): void {
	writeFileSync(join(checkout, PORT_FILE), String(port));
}

/** Null when the checkout has no running server. The file can be left from a stopped server, whose port another checkout now has. */
export async function findDevServerPort(checkout: string): Promise<number | null> {
	const portFile = join(checkout, PORT_FILE);
	if (!existsSync(portFile)) return null;
	const port = Number(readFileSync(portFile, "utf8"));
	const serverCheckout = await fetchServerCheckout(port);
	return serverCheckout === checkout ? port : null;
}

async function fetchServerCheckout(port: number): Promise<string | undefined> {
	try {
		const response = await fetch(`http://127.0.0.1:${port}/checkout`);
		const body: unknown = await response.json();
		return stringField(body, "checkout");
	} catch {
		return undefined;
	}
}

import { existsSync } from "node:fs";
import { resolve } from "node:path";

/** Null in the `open-design` executable, which has no source files beside it. */
export function findCheckout(): string | null {
	const checkout = resolve(import.meta.dir, "../..");
	const editorPage = resolve(checkout, "src/editor/index.html");
	return existsSync(editorPage) ? checkout : null;
}

/**
 * Bun bundles the editor on its first request and puts the working directory into the script and style URLs, which
 * gives a blank page from a folder outside the checkout. The `open-design` executable has the editor bundled already.
 */
export function enterCheckout(): void {
	const checkout = findCheckout();
	if (checkout) process.chdir(checkout);
}

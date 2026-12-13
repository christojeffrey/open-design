import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Bun bundles the editor on its first request and puts the working directory into the script and style URLs, which
 * gives a blank page from a folder outside the checkout. The `open-design` executable has the editor bundled already.
 */
export function enterCheckout(): void {
	const checkout = join(import.meta.dir, "../..");
	const editorPage = join(checkout, "src/editor/index.html");
	if (existsSync(editorPage)) process.chdir(checkout);
}

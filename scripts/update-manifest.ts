/** Prints the latest.json that the app's updater reads: bun scripts/update-manifest.ts v1.2.3 <folder of .sig files> */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const REPOSITORY = "https://github.com/christojeffrey/open-design";
const [tag, signatureFolder] = process.argv.slice(2);
if (!tag || !signatureFolder) {
	console.error("usage: bun scripts/update-manifest.ts <tag> <folder of .sig files>");
	process.exit(2);
}
const platform = (arch: string) => {
	const archive = `open-design-macos-${arch}.app.tar.gz`;
	return {
		url: `${REPOSITORY}/releases/download/${tag}/${archive}`,
		signature: readFileSync(join(signatureFolder, `${archive}.sig`), "utf8"),
	};
};
const manifest = {
	version: tag.replace(/^v/, ""),
	platforms: { "darwin-aarch64": platform("arm64"), "darwin-x86_64": platform("x64") },
};
console.log(JSON.stringify(manifest, null, 2));

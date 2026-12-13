/** Prints the latest.json that the app's updater reads: bun scripts/update-manifest.ts v1.2.3 <folder of .sig files> */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const REPOSITORY = "https://github.com/christojeffrey/open-design";
const [tag, signatureFolder] = process.argv.slice(2);
if (!tag || !signatureFolder) {
	console.error("usage: bun scripts/update-manifest.ts <tag> <folder of .sig files>");
	process.exit(2);
}
const platform = (file: string) => {
	const signaturePath = join(signatureFolder, `${file}.sig`);
	return {
		url: `${REPOSITORY}/releases/download/${tag}/${file}`,
		signature: readFileSync(signaturePath, "utf8"),
	};
};
const manifest = {
	version: tag.replace(/^v/, ""),
	platforms: {
		"darwin-aarch64": platform("open-design-macos-arm64.app.tar.gz"),
		"darwin-x86_64": platform("open-design-macos-x64.app.tar.gz"),
		"windows-x86_64": platform("open-design-windows-x64-setup.exe"),
	},
};
const manifestText = JSON.stringify(manifest, null, 2);
console.log(manifestText);

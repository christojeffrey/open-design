/** Sets the version of the CLI and the app: bun scripts/set-version.ts 1.2.3 */
import { readFileSync, writeFileSync } from "node:fs";

const version = process.argv[2]?.replace(/^v/, "") ?? "";
if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version)) {
	console.error(`"${version}" is not a version like 1.2.3`);
	process.exit(1);
}
const replaceIn = (file: string, pattern: RegExp, replacement: string) => {
	const text = readFileSync(file, "utf8");
	if (!pattern.test(text)) throw new Error(`${file} has no version to set`);
	const updated = text.replace(pattern, replacement);
	writeFileSync(file, updated);
};
replaceIn("package.json", /"version": "[^"]*"/, `"version": "${version}"`);
replaceIn("src-tauri/tauri.conf.json", /"version": "[^"]*"/, `"version": "${version}"`);
replaceIn("src-tauri/Cargo.toml", /^version = "[^"]*"/m, `version = "${version}"`);
console.log(version);

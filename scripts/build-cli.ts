/**
 * Builds the `open-design` CLI as one executable for this machine's platform: bun scripts/build-cli.ts [outfile]
 *
 * lightningcss picks its native module with a computed require, which `bun build --compile` cannot follow,
 * so a plugin rewrites that require to the package of this platform.
 */
import { familySync, MUSL } from "detect-libc";

const outfile = process.argv[2] ?? "dist/open-design";
const parts: string[] = [process.platform, process.arch];
if (process.platform === "linux") {
	const libcFamily = familySync();
	parts.push(libcFamily === MUSL ? "musl" : "gnu");
} else if (process.platform === "win32") {
	parts.push("msvc");
}
const lightningcssPackage = `lightningcss-${parts.join("-")}`;

const result = await Bun.build({
	entrypoints: ["src/cli.ts"],
	compile: { outfile },
	minify: true,
	// Playwright reaches these only for Firefox BiDi and Electron, which open-design does not use.
	external: ["chromium-bidi", "electron"],
	plugins: [
		{
			name: "lightningcss-native",
			setup(build) {
				build.onLoad({ filter: /lightningcss[\\/]node[\\/]index\.js$/ }, async (args) => {
					const source = await Bun.file(args.path).text();
					const packageLiteral = JSON.stringify(lightningcssPackage);
					const contents = source.replace(/let native;[\s\S]*?\n}\n/, `const native = require(${packageLiteral});\n`);
					if (contents === source) throw new Error("lightningcss/node/index.js changed: update scripts/build-cli.ts");
					return { contents, loader: "js" };
				});
			},
		},
	],
});
if (!result.success) {
	for (const log of result.logs) console.error(log);
	process.exit(1);
}
console.log(outfile);

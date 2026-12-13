/**
 * Builds the desktop app: bun scripts/build-app.ts [tauri build arguments…]
 *
 * Tauri bundles `open-design` as a sidecar named src-tauri/binaries/open-design-cli-<target triple> (not open-design, which Tauri reserves for the app itself). `open-design` is a Bun executable with native
 * modules for the machine that builds it, so the app is built for the host target only: run this on each platform.
 */
import { mkdirSync } from "node:fs";

const rustc = Bun.spawnSync(["rustc", "-vV"], { stdout: "pipe" });
const rustcText = rustc.stdout.toString();
const host = /^host: (\S+)$/m.exec(rustcText)?.[1];
if (!host) {
	console.error("rustc not found: install Rust from https://rustup.rs");
	process.exit(1);
}
const extension = host.includes("windows") ? ".exe" : "";

mkdirSync("src-tauri/binaries", { recursive: true });
const cli = Bun.spawnSync(["bun", "scripts/build-cli.ts", `src-tauri/binaries/open-design-cli-${host}${extension}`], { stdout: "inherit", stderr: "inherit" });
if (cli.exitCode !== 0) process.exit(cli.exitCode ?? 1);

const tauriArguments = process.argv.slice(2);
const tauri = Bun.spawnSync(["bun", "x", "tauri", "build", "--target", host, ...tauriArguments], { stdout: "inherit", stderr: "inherit" });
process.exit(tauri.exitCode ?? 1);

#!/usr/bin/env bun
/**
 * bun bench/make-folders.ts <out folder>
 *
 * Writes the test folders `frames-50`, `frames-150` and `frames-300` into <out folder>. Each has one page `bench`
 * with that many frames, copied in turn from the frames of the example transfer page, with its components, system
 * and config. Also copies the whole example screens folder to `vault`.
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const SOURCE = join(homedir(), "design/screens");
export const FRAME_COUNTS = [50, 150, 300];
const FRAMES_PER_ROW = 10;
const COLUMN_WIDTH = 1600;
const ROW_HEIGHT = 1100;

const out = resolve(process.argv[2] ?? "");
if (!process.argv[2] || out.startsWith(resolve(join(homedir(), "Documents/obsidian")))) {
	console.log("usage: bun bench/make-folders.ts <out folder outside the vault>");
	process.exit(2);
}

const transfer = readFileSync(join(SOURCE, "transfer.design.jsx"), "utf8");
const sourceFrames = [...transfer.matchAll(/^\t<Frame [\s\S]*?^\t<\/Frame>/gm)].map((match) => match[0].replace(/ goto="[^"]*"/g, ""));

for (const count of FRAME_COUNTS) {
	const folder = join(out, `frames-${count}`);
	rmSync(folder, { recursive: true, force: true });
	mkdirSync(folder, { recursive: true });
	for (const file of ["components.design.jsx", "system.design.jsx", "design.config.json"]) cpSync(join(SOURCE, file), join(folder, file));
	const frames = Array.from({ length: count }, (_, index) => {
		const frame = sourceFrames[index % sourceFrames.length] ?? "";
		const x = (index % FRAMES_PER_ROW) * COLUMN_WIDTH;
		const y = Math.floor(index / FRAMES_PER_ROW) * ROW_HEIGHT;
		return frame.replace(/^\t<Frame id="[^"]*"([^>]*?) x=\{-?[\d.]+\} y=\{-?[\d.]+\}/, `\t<Frame id="frame-${index + 1}"$1 x={${x}} y={${y}}`);
	});
	writeFileSync(join(folder, "bench.design.jsx"), `<Section name="Bench" x={0} y={0}>\n${frames.join("\n")}\n</Section>\n`);
	console.log(folder);
}

const vault = join(out, "vault");
rmSync(vault, { recursive: true, force: true });
cpSync(SOURCE, vault, { recursive: true, filter: (path) => !path.startsWith(join(SOURCE, "out")) });
console.log(vault);

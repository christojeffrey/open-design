#!/usr/bin/env bun
/**
 * bun bench/make-folders.ts <design folder> <out folder>
 *
 * Writes the test folders `frames-50`, `frames-150` and `frames-300` into <out folder>. Each has one page `bench`
 * with that many frames, copied in turn from the frames of the page of <design folder> that has the most frames,
 * with its components, system and .opd file. Also copies the whole design folder to `copy`.
 */
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { expandHome } from "../src/server/utils";

const FRAME_COUNTS = [50, 150, 300];
const FRAMES_PER_ROW = 10;
const COLUMN_WIDTH = 1600;
const ROW_HEIGHT = 1100;

const [sourceArgument, outArgument] = process.argv.slice(2);
const SOURCE = resolve(expandHome(sourceArgument ?? ""));
const out = resolve(expandHome(outArgument ?? ""));
if (!sourceArgument || !outArgument || out.startsWith(SOURCE)) {
	console.log("usage: bun bench/make-folders.ts <design folder> <out folder outside the design folder>");
	process.exit(2);
}

const FRAME = /^\t<Frame [\s\S]*?^\t<\/Frame>/gm;
const pageTexts = readdirSync(SOURCE)
	.filter((file) => file.endsWith(".design.jsx"))
	.map((file) => readFileSync(join(SOURCE, file), "utf8"));
const biggestPage = pageTexts.sort((a, b) => [...b.matchAll(FRAME)].length - [...a.matchAll(FRAME)].length)[0] ?? "";
const sourceFrames = [...biggestPage.matchAll(FRAME)].map((match) => match[0].replace(/ goto="[^"]*"/g, ""));
if (sourceFrames.length === 0) {
	console.log(`${SOURCE} has no page with frames`);
	process.exit(1);
}

for (const count of FRAME_COUNTS) {
	const folder = join(out, `frames-${count}`);
	rmSync(folder, { recursive: true, force: true });
	mkdirSync(folder, { recursive: true });
	const sharedFiles = readdirSync(SOURCE).filter((file) => file === "components.design.jsx" || file === "system.design.jsx" || file.endsWith(".opd"));
	for (const file of sharedFiles) cpSync(join(SOURCE, file), join(folder, file));
	const frames = Array.from({ length: count }, (_, index) => {
		const frame = sourceFrames[index % sourceFrames.length] ?? "";
		const x = (index % FRAMES_PER_ROW) * COLUMN_WIDTH;
		const y = Math.floor(index / FRAMES_PER_ROW) * ROW_HEIGHT;
		return frame.replace(/^\t<Frame id="[^"]*"([^>]*?) x=\{-?[\d.]+\} y=\{-?[\d.]+\}/, `\t<Frame id="frame-${index + 1}"$1 x={${x}} y={${y}}`);
	});
	writeFileSync(join(folder, "bench.design.jsx"), `<Section name="Bench" x={0} y={0}>\n${frames.join("\n")}\n</Section>\n`);
	console.log(folder);
}

const copy = join(out, "copy");
rmSync(copy, { recursive: true, force: true });
cpSync(SOURCE, copy, { recursive: true, filter: (path) => !path.startsWith(join(SOURCE, "out")) });
console.log(copy);

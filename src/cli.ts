#!/usr/bin/env bun
/**
 * open-design dev <folder>                 open the editor on a design folder; --host, --port
 * open-design check <folder>               list problems; exit 1 on an error
 * open-design render <folder> [filter]     write PNGs of the frames to <folder>/out/; --browser
 * open-design comments <folder>            list the open comments of each page
 * open-design --version                    print the version
 */
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { version } from "../package.json";
import { COMMENTS_SUFFIX, formatComments, readComments } from "./core/comments";
import { COMPONENTS_PAGE, checkProject, formatProblem } from "./core/project";
import { expandHome, readProject, startServer } from "./server/server";

const { values: flags, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		host: { type: "string" },
		port: { type: "string", default: "4400" },
		browser: { type: "string" },
		version: { type: "boolean", short: "v" },
	},
});
const [command, folder = ".", filter = ""] = positionals;
const root = resolve(expandHome(folder));

async function dev() {
	const server = await startServer({ root, host: flags.host, port: Number(flags.port) });
	console.log(`open-design: ${server.url}  (${root})`);
}

async function check() {
	const problems = checkProject(readProject(root));
	for (const problem of problems) console.log(formatProblem(problem));
	const errors = problems.filter((problem) => problem.level === "error").length;
	console.log(`${errors} errors, ${problems.length - errors} warnings`);
	process.exit(errors ? 1 : 0);
}

/** Installed Chrome and Chromium executables, tried when Playwright has not downloaded its own. */
const SYSTEM_BROWSERS = [
	"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
	"/Applications/Chromium.app/Contents/MacOS/Chromium",
	"/usr/bin/google-chrome",
	"/usr/bin/chromium",
	"/usr/bin/chromium-browser",
];

/** `--browser`, else Playwright's Chromium, else an installed Chrome or Chromium. */
async function launchBrowser() {
	const { chromium } = await import("playwright");
	const executablePath = flags.browser ?? (existsSync(chromium.executablePath()) ? undefined : SYSTEM_BROWSERS.find((path) => existsSync(path)));
	if (!executablePath && !existsSync(chromium.executablePath())) {
		console.error("open-design render needs Chrome or Chromium. Install Google Chrome, or pass --browser with the path of a Chromium executable.");
		process.exit(1);
	}
	return chromium.launch({ executablePath });
}

async function render() {
	const server = await startServer({ root, port: 0, watchFiles: false });
	await server.framesScanned();
	const project = server.project();
	const out = join(root, "out");
	const browser = await launchBrowser();
	const page = await browser.newPage({ deviceScaleFactor: 1 });
	const jobs: { key: string; file: string; w: number; h: number }[] = [];
	for (const projectPage of project.pages) {
		for (const frame of projectPage.frames) jobs.push({ key: `${projectPage.name}#${frame.id}`, file: join(out, projectPage.name, `${frame.id}.png`), w: frame.w, h: frame.h });
		if (projectPage.name === COMPONENTS_PAGE) {
			for (const name of project.components.keys()) jobs.push({ key: `component:${name}`, file: join(out, COMPONENTS_PAGE, `${name}.png`), w: 0, h: 0 });
		}
	}
	let count = 0;
	for (const job of jobs) {
		if (filter && !job.key.includes(filter)) continue;
		mkdirSync(join(job.file, ".."), { recursive: true });
		await page.setViewportSize({ width: job.w || 1600, height: job.h || 1200 });
		await page.goto(`${server.url}/frame?key=${encodeURIComponent(job.key)}`);
		await page.evaluate(() => document.fonts.ready);
		const target = job.w ? page : page.locator("body > *").first();
		await target.screenshot({ path: job.file });
		console.log(job.file);
		count++;
	}
	await browser.close();
	server.stop();
	console.log(`${count} PNGs`);
}

async function comments() {
	const frames = new Set(readProject(root).pages.flatMap((projectPage) => projectPage.frames.map((frame) => frame.id)));
	let open = 0;
	for (const file of readdirSync(root).filter((fileName) => fileName.endsWith(COMMENTS_SUFFIX)).sort()) {
		const page = file.slice(0, -COMMENTS_SUFFIX.length);
		const { comments: all, error } = readComments(readFileSync(join(root, file), "utf8"));
		if (error) console.log(`${file}: ${error}`);
		const unresolved = all.filter((comment) => comment.status === "open");
		open += unresolved.length;
		for (const line of formatComments(page, unresolved, frames)) console.log(line);
	}
	console.log(`${open} open comments`);
	if (open) console.log(`To reply, add <Reply to="c1" by="claude" at="…">text</Reply> after the thread. To resolve, set status="resolved" on the <Comment>.`);
}

if (flags.version || command === "version") {
	console.log(version);
	process.exit(0);
}
const commands: Record<string, () => Promise<void>> = { dev, check, render, comments };
const run = commands[command ?? ""];
if (!run) {
	console.log("usage: open-design dev|check|render|comments <folder> [filter] [--host <address>] [--port <number>] [--browser <path>]");
	process.exit(2);
}
await run();

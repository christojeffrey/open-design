import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { componentKey, frameKey } from "../core/frames";
import type { Size } from "../core/geometry";
import { COMPONENTS_PAGE, type Project } from "../core/project";
import { startServer } from "../server/server";

const SYSTEM_BROWSERS = [
	"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
	"/Applications/Chromium.app/Contents/MacOS/Chromium",
	"/usr/bin/google-chrome",
	"/usr/bin/chromium",
	"/usr/bin/chromium-browser",
];

/** A null `size` is a component set: its picture is as large as its content. */
type ScreenshotJob = { key: string; file: string; size: Size | null };

export async function renderPngs(folderPath: string, filter: string, browserPath: string | undefined): Promise<void> {
	const server = await startServer({ folderPath, port: 0, watchFiles: false });
	await server.framesScanned();
	const project = server.project();
	const outputFolder = join(folderPath, "out");
	const browser = await launchBrowser(browserPath);
	const browserTab = await browser.newPage({ deviceScaleFactor: 1 });
	let pngCount = 0;
	for (const job of screenshotJobs(project, outputFolder)) {
		if (filter && !job.key.includes(filter)) continue;
		const fileFolder = join(job.file, "..");
		mkdirSync(fileFolder, { recursive: true });
		await browserTab.setViewportSize({ width: job.size?.w || 1600, height: job.size?.h || 1200 });
		const encodedKey = encodeURIComponent(job.key);
		await browserTab.goto(`${server.url}/frame?key=${encodedKey}`);
		await browserTab.evaluate(() => document.fonts.ready);
		const screenshotSubject = job.size?.w ? browserTab : browserTab.locator("body > *").first();
		await screenshotSubject.screenshot({ path: job.file });
		console.log(job.file);
		pngCount++;
	}
	await browser.close();
	server.stop();
	console.log(`${pngCount} PNGs`);
}

function screenshotJobs(project: Project, outputFolder: string): ScreenshotJob[] {
	return project.pages.flatMap((page) => {
		const frameJobs: ScreenshotJob[] = page.frames.map((frame) => {
			const key = frameKey(page.name, frame.id);
			const file = join(outputFolder, page.name, `${frame.id}.png`);
			return { key, file, size: { w: frame.w, h: frame.h } };
		});
		if (page.name !== COMPONENTS_PAGE) return frameJobs;
		const componentNames = [...project.components.keys()];
		const componentJobs: ScreenshotJob[] = componentNames.map((name) => {
			const key = componentKey(name);
			const file = join(outputFolder, COMPONENTS_PAGE, `${name}.png`);
			return { key, file, size: null };
		});
		return [...frameJobs, ...componentJobs];
	});
}

/** `--browser`, else Playwright's Chromium, else an installed Chrome or Chromium. */
async function launchBrowser(browserPath: string | undefined) {
	const { chromium } = await import("playwright");
	const playwrightPath = chromium.executablePath();
	const executablePath = browserPath ?? (existsSync(playwrightPath) ? undefined : SYSTEM_BROWSERS.find((path) => existsSync(path)));
	if (!executablePath && !existsSync(playwrightPath)) {
		console.error("open-design render needs Chrome or Chromium. Install Google Chrome, or pass --browser with the path of a Chromium executable.");
		process.exit(1);
	}
	return chromium.launch({ executablePath });
}

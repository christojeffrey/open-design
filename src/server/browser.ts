import { existsSync } from "node:fs";

const SYSTEM_BROWSERS = [
	"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
	"/Applications/Chromium.app/Contents/MacOS/Chromium",
	"/usr/bin/google-chrome",
	"/usr/bin/chromium",
	"/usr/bin/chromium-browser",
];

/** `--browser`, else Playwright's Chromium, else an installed Chrome or Chromium. */
export async function launchBrowser(browserPath: string | undefined) {
	const { chromium } = await import("playwright");
	const playwrightPath = chromium.executablePath();
	const executablePath = browserPath ?? (existsSync(playwrightPath) ? undefined : SYSTEM_BROWSERS.find((path) => existsSync(path)));
	if (!executablePath && !existsSync(playwrightPath)) {
		console.error("open-design needs Chrome or Chromium to draw frames. Install Google Chrome, or pass --browser with the path of a Chromium executable.");
		process.exit(1);
	}
	return chromium.launch({ executablePath });
}

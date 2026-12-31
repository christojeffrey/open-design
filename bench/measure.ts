#!/usr/bin/env bun
/**
 * bun bench/measure.ts <design folder> <out folder> [folder name…]
 *
 * Writes fresh test folders from <design folder> with bench/make-folders.ts, then opens the editor on each in headless
 * Chromium and prints one table row per folder. The editor runs on ports from 4410 up.
 *
 * BENCH_PAGE names the page to open in `copy`, the copy of the design folder (default: the first page).
 * BENCH_RENDER is the `open-design render` filter to time on `copy` (default: none, which skips the render).
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { type Page, chromium } from "playwright";
import { nodeAt, parse } from "../src/core/parse";
import { MIN_CONTENT_SIZE } from "../src/editor/canvas/frame-layer";
import { openFolderInRunningServer } from "../src/server/join-server";

const [source = "", outArgument = ""] = process.argv.slice(2);
const out = resolve(outArgument);
const only = process.argv.slice(4);
const COPY_PAGE = process.env.BENCH_PAGE ?? readdirSync(resolve(source)).find((file) => file.endsWith(".design.jsx") && !["components.design.jsx", "system.design.jsx"].includes(file))?.replace(".design.jsx", "") ?? "";
const CASES = [
	{ folder: "frames-50", page: "bench" },
	{ folder: "frames-150", page: "bench" },
	{ folder: "frames-300", page: "bench" },
	{ folder: "copy", page: COPY_PAGE },
].filter((testCase) => only.length === 0 || only.includes(testCase.folder));
const VIEWPORT = { width: 1440, height: 900 };
const TIMEOUT_MILLIS = 300_000;
const RENDER_FILTER = process.env.BENCH_RENDER ?? "";

type Result = Record<string, string | number>;

const made = Bun.spawnSync(["bun", join(import.meta.dir, "make-folders.ts"), source, out], { stdout: "inherit", stderr: "inherit" });
if (made.exitCode !== 0) process.exit(made.exitCode ?? 1);

const browser = await chromium.launch({ channel: "chromium" });
const results: Result[] = [];
let port = 4410;
for (const testCase of CASES) {
	results.push(await measureFolder(join(out, testCase.folder), testCase.page, port++));
	console.log(JSON.stringify(results[results.length - 1]));
}
await browser.close();

const columns = Object.keys(results[0] ?? {});
console.log(`\n| ${columns.join(" | ")} |\n|${columns.map(() => "---").join("|")}|`);
for (const result of results) console.log(`| ${columns.map((column) => result[column]).join(" | ")} |`);
writeFileSync(join(out, "results.json"), JSON.stringify(results, null, "\t"));

async function measureFolder(folder: string, pageName: string, serverPort: number): Promise<Result> {
	const startedAt = performance.now();
	const server = Bun.spawn(["bun", join(import.meta.dir, "../src/cli.ts"), "app-server", "--port", String(serverPort)], { stdin: "pipe", stdout: "pipe", stderr: "inherit" });
	await waitForLine(server.stdout, "[]");
	const opened = await openFolderInRunningServer(serverPort, { path: folder });
	if (!opened || "error" in opened) throw new Error(opened?.error ?? "the server does not answer");
	const folderUrl = `http://localhost:${serverPort}/${opened.name}/`;
	const serverStartMillis = performance.now() - startedAt;

	const page = await browser.newPage({ viewport: VIEWPORT });
	page.setDefaultTimeout(TIMEOUT_MILLIS);
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("Performance.enable");
	let cssRequests = 0;
	let cssBytes = 0;
	page.on("requestfinished", async (request) => {
		if (!new URL(request.url()).pathname.endsWith("/api/css")) return;
		cssRequests++;
		cssBytes += Math.max(0, (await request.sizes()).responseBodySize);
	});
	const socketMessages: { type: string; at: number }[] = [];
	page.on("websocket", (socket) => socket.on("framereceived", (frame) => socketMessages.push({ type: JSON.parse(String(frame.payload)).type, at: performance.now() })));

	await page.addInitScript(recordLongTasks);
	const loadStartedAt = performance.now();
	await page.goto(`${folderUrl}editor?run=${Date.now()}#page=${pageName}`);
	await page.waitForSelector(".world > .frame");
	const canvasDrawnMillis = performance.now() - loadStartedAt;
	await page.waitForFunction(framesInViewShown, MIN_CONTENT_SIZE, { polling: 100 });
	const loadMillis = performance.now() - loadStartedAt;
	const framesOnPage = await page.locator(".world > .frame").count();
	const framesRendered = await page.evaluate(countDrawnFrames);
	const longestLoadTaskMillis = Number(await page.evaluate(() => Math.max(0, ...Reflect.get(window, "longTaskMillis"))));

	await cdp.send("HeapProfiler.collectGarbage");
	const { metrics } = await cdp.send("Performance.getMetrics");
	const metric = (name: string) => metrics.find((entry) => entry.name === name)?.value ?? 0;

	const canvasBox = await page.locator(".canvas").boundingBox();
	const centerX = (canvasBox?.x ?? 0) + (canvasBox?.width ?? 0) / 2;
	const centerY = (canvasBox?.y ?? 0) + (canvasBox?.height ?? 0) / 2;
	await page.mouse.move(centerX, centerY);
	const pan = await measureFrames(page, async (step) => page.mouse.wheel(step < 30 ? 15 : -15, step < 30 ? 10 : -10));
	await page.keyboard.down("Control");
	const zoom = await measureFrames(page, async (step) => page.mouse.wheel(0, step < 30 ? -8 : 8));
	await page.keyboard.up("Control");

	const fitTransform = await page.evaluate(() => document.querySelector(".world")?.getAttribute("style"));
	const centerFrame = await page.evaluate(frameNearestCenter);
	const zoomedInAt = performance.now();
	await page.mouse.click(centerFrame.x, centerFrame.y);
	await page.keyboard.press("Shift+2");
	await page.waitForFunction((before) => document.querySelector(".world")?.getAttribute("style") !== before, fitTransform, { polling: 10 });
	await page.waitForFunction(framesInViewShown, MIN_CONTENT_SIZE, { polling: 20 });
	const zoomInContentMillis = performance.now() - zoomedInAt;
	const framesWithContentZoomedIn = await page.evaluate(countDrawnFrames);
	await page.waitForTimeout(1000);
	const panZoomedIn = await measureFrames(page, async (step) => page.mouse.wheel(step < 30 ? 15 : -15, step < 30 ? 10 : -10));
	await page.keyboard.press("Shift+1");
	await page.waitForTimeout(1000);

	const { framePath, labelX, labelY } = await page.evaluate(frameLabelInCanvas);
	await page.mouse.move(labelX, labelY);
	await page.mouse.down();
	const drag = await measureFrames(page, async (step) => page.mouse.move(labelX + step * 3, labelY + step * 2));
	await page.evaluate(recordPointerUpToPaint);
	await page.mouse.up();
	const canvasEditMillis = Number(await (await page.waitForFunction(() => Reflect.get(window, "pointerUpToPaintMillis"))).jsonValue());

	await page.evaluate(() => fetch("api/frame-shell"));

	const file = join(folder, `${pageName}.design.jsx`);
	const marker = `Marker${Date.now()}`;
	const text = readFileSync(file, "utf8");
	const markerAt = openTagClose(text, framePath) + 1;
	const messagesBefore = socketMessages.length;
	const writtenAt = performance.now();
	writeFileSync(file, `${text.slice(0, markerAt)}<span class="w-[1234px]">${marker}</span>${text.slice(markerAt)}`);
	const shown = await page.waitForFunction(frameShows, marker, { polling: 20 }).then(
		() => true,
		() => false,
	);
	const fileEditMillis = performance.now() - writtenAt;
	await waitUntil(() => socketMessages.slice(messagesBefore).some((message) => message.type === "css"));
	const pageMessage = socketMessages.slice(messagesBefore).find((message) => message.type === "page");
	const cssMessage = socketMessages.slice(messagesBefore).find((message) => message.type === "css");

	await page.close();
	server.kill();
	await server.exited;
	const render = folder.endsWith("/copy") && RENDER_FILTER ? measureRender(folder) : null;
	return {
		folder: folder.split("/").pop() ?? folder,
		frames: framesOnPage,
		"server start s": seconds(serverStartMillis),
		"canvas drawn s": seconds(canvasDrawnMillis),
		"frames in view s": seconds(loadMillis),
		"longest task in load ms": Math.round(longestLoadTaskMillis),
		"drawn frames": framesRendered,
		"heap MB": Math.round(metric("JSHeapUsedSize") / 1e6),
		documents: metric("Documents"),
		"DOM nodes": metric("Nodes"),
		"css requests": cssRequests,
		"css MB downloaded": Math.round(cssBytes / 1e5) / 10,
		"pan fps": pan.fps,
		"zoom fps": zoom.fps,
		"content after zoom to a frame ms": Math.round(zoomInContentMillis),
		"drawn frames zoomed in": framesWithContentZoomedIn,
		"pan fps zoomed in": panZoomedIn.fps,
		"drag fps": drag.fps,
		"longest frame ms": Math.max(pan.longestFrameMillis, zoom.longestFrameMillis, panZoomedIn.longestFrameMillis, drag.longestFrameMillis),
		"canvas edit ms": Math.round(canvasEditMillis),
		"file edit ms": shown ? Math.round(fileEditMillis) : "timeout",
		"file to page message ms": pageMessage ? Math.round(pageMessage.at - writtenAt) : "none",
		"css rebuild ms": pageMessage && cssMessage ? Math.round(cssMessage.at - pageMessage.at) : "none",
		[`open-design render ${RENDER_FILTER}`]: render ? `${render.pngs} PNGs in ${seconds(render.millis)} s${render.failed ? ", failed" : ""}` : "",
	};
}

function measureRender(folder: string): { pngs: number; millis: number; failed: boolean } {
	const startedAt = performance.now();
	const render = Bun.spawnSync(["bun", join(import.meta.dir, "../src/cli.ts"), "render", folder, RENDER_FILTER], { stdout: "pipe", stderr: "pipe" });
	const pngs = render.stdout.toString().split("\n").filter((line) => line.endsWith(".png")).length;
	return { pngs, millis: performance.now() - startedAt, failed: render.exitCode !== 0 };
}

function openTagClose(text: string, path: string): number {
	const node = nodeAt(parse(text), path);
	if (!node) throw new Error(`the page has no node ${path}`);
	return node.openTagClose;
}

/** The center of the frame nearest to the center of the canvas, where a click selects that frame. */
function frameNearestCenter(): { x: number; y: number } {
	const canvas = document.querySelector(".canvas")?.getBoundingClientRect();
	if (!canvas) throw new Error("no canvas");
	const distance = (rect: DOMRect) => Math.hypot(rect.left + rect.width / 2 - canvas.left - canvas.width / 2, rect.top + rect.height / 2 - canvas.top - canvas.height / 2);
	const rects = [...document.querySelectorAll(".world > .frame")].map((frame) => frame.getBoundingClientRect()).sort((first, second) => distance(first) - distance(second));
	const nearest = rects[0];
	if (!nearest) throw new Error("no frame in the canvas");
	return { x: nearest.left + nearest.width / 2, y: nearest.top + nearest.height / 2 };
}

/** The label of the frame nearest to the center of the canvas, which selects and moves that frame. */
function frameLabelInCanvas(): { framePath: string; labelX: number; labelY: number } {
	const canvas = document.querySelector(".canvas")?.getBoundingClientRect();
	if (!canvas) throw new Error("no canvas");
	const centerX = canvas.left + canvas.width / 2;
	const centerY = canvas.top + canvas.height / 2;
	const labels = [...document.querySelectorAll(".frame-label[data-label]")].map((label) => ({ label, rect: label.getBoundingClientRect() }));
	const inCanvas = labels.filter(({ rect }) => rect.top > canvas.top + 30 && rect.bottom < canvas.bottom - 120 && rect.left > canvas.left + 30 && rect.right < canvas.right - 200);
	inCanvas.sort((first, second) => Math.hypot(first.rect.left - centerX, first.rect.top - centerY) - Math.hypot(second.rect.left - centerX, second.rect.top - centerY));
	const nearest = inCanvas[0];
	if (!nearest) throw new Error("no frame label in the canvas");
	return { framePath: nearest.label.getAttribute("data-label") ?? "", labelX: nearest.rect.left + 5, labelY: nearest.rect.top + 5 };
}

async function waitUntil(condition: () => boolean): Promise<void> {
	const deadline = performance.now() + TIMEOUT_MILLIS;
	while (!condition() && performance.now() < deadline) await Bun.sleep(20);
}

function seconds(millis: number): number {
	return Math.round(millis / 100) / 10;
}

async function waitForLine(stream: ReadableStream<Uint8Array>, prefix: string): Promise<void> {
	const decoder = new TextDecoder();
	let output = "";
	for await (const chunk of stream) {
		output += decoder.decode(chunk);
		if (output.includes(prefix)) return;
	}
	throw new Error(`the server stopped before it printed ${prefix}`);
}

/** Runs 60 input steps 16 ms apart and counts the animation frames that the page drew meanwhile. */
async function measureFrames(page: Page, step: (index: number) => Promise<void>): Promise<{ fps: number; longestFrameMillis: number }> {
	await page.evaluate(() => {
		const frameTimes: number[] = [];
		Reflect.set(window, "benchFrameTimes", frameTimes);
		const count = (time: number) => {
			frameTimes.push(time);
			if (Reflect.get(window, "benchFrameTimes") === frameTimes) requestAnimationFrame(count);
		};
		requestAnimationFrame(count);
	});
	for (let index = 0; index < 60; index++) {
		await step(index);
		await page.waitForTimeout(16);
	}
	const frameTimes: number[] = await page.evaluate(() => {
		const times = Reflect.get(window, "benchFrameTimes");
		Reflect.set(window, "benchFrameTimes", null);
		return times;
	});
	const first = frameTimes[0] ?? 0;
	const last = frameTimes[frameTimes.length - 1] ?? 0;
	const gaps = frameTimes.slice(1).map((time, index) => time - (frameTimes[index] ?? time));
	return { fps: Math.round(((frameTimes.length - 1) * 1000) / Math.max(1, last - first)), longestFrameMillis: Math.round(Math.max(0, ...gaps)) };
}

/** Whether each frame in the view that is large enough to show its content shows it, with its stylesheet. */
function framesInViewShown(minContentSize: number): boolean {
	const canvas = document.querySelector(".canvas")?.getBoundingClientRect();
	if (!canvas) return false;
	const frames = [...document.querySelectorAll(".world > .frame")].filter((frame) => {
		const rect = frame.getBoundingClientRect();
		return Math.max(rect.width, rect.height) >= minContentSize && rect.right > canvas.left && rect.left < canvas.right && rect.bottom > canvas.top && rect.top < canvas.bottom;
	});
	const frameDocument = document.querySelector<HTMLIFrameElement>(".frame-world-iframe")?.contentDocument;
	const stylesheet = frameDocument?.querySelector<HTMLLinkElement>('link[href*="frameUnits"]');
	return !!stylesheet?.sheet && frames.every((frame) => !!frameDocument?.querySelector(`[data-root="${frame.getAttribute("data-root")}"]`)?.firstElementChild);
}

function countDrawnFrames(): number {
	return document.querySelector<HTMLIFrameElement>(".frame-world-iframe")?.contentDocument?.querySelectorAll(".frame-host").length ?? 0;
}

function recordLongTasks(): void {
	const longTaskMillis: number[] = [];
	Reflect.set(window, "longTaskMillis", longTaskMillis);
	new PerformanceObserver((list) => {
		for (const entry of list.getEntries()) longTaskMillis.push(entry.duration);
	}).observe({ type: "longtask", buffered: true });
}

function recordPointerUpToPaint(): void {
	Reflect.set(window, "pointerUpToPaintMillis", 0);
	window.addEventListener(
		"pointerup",
		() => {
			const startedAt = performance.now();
			requestAnimationFrame(() => setTimeout(() => Reflect.set(window, "pointerUpToPaintMillis", Math.max(1, performance.now() - startedAt))));
		},
		{ capture: true, once: true },
	);
}

function frameShows(marker: string): boolean {
	return !!document.querySelector<HTMLIFrameElement>(".frame-world-iframe")?.contentDocument?.body?.textContent?.includes(marker);
}

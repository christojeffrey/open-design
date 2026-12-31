/** The problems that only a drawn frame shows: text that runs into other text, and text that a box cuts off. */
import { frameKey } from "../core/frames";
import { COMPONENTS_PAGE } from "../core/project";
import type { Problem } from "../core/render";
import { launchBrowser } from "./browser";
import { startServer } from "./server";

/** Frames that annotate the design. They are not screens. */
const NOTE_PREFIX = "note-";
const PARALLEL_PAGES = 6;

/**
 * Runs in the frame page, so it uses nothing from this module.
 * Two texts collide only inside one positioned layer: a dialog over a page is not a collision.
 * A text is measured as far as it is visible, so a truncated or scrolled text does not collide.
 * The class `text-clip` states that a design cuts a text on purpose.
 */
function textDefects(): string[] {
	const MIN_X = 3;
	const MIN_Y = 6;
	type Box = { left: number; top: number; right: number; bottom: number };
	type Text = { label: string; layer: Element; boxes: Box[] };
	const texts: Text[] = [];
	const cut = new Set<string>();
	const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const parent = node.parentElement;
		const value = node.textContent?.replace(/\s+/g, " ").trim();
		if (!parent || !value || !parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
		const label = value.length > 40 ? `${value.slice(0, 39)}…` : value;
		const range = document.createRange();
		range.selectNodeContents(node);
		let boxes: Box[] = [...range.getClientRects()].map(({ left, top, right, bottom }) => ({ left, top, right, bottom }));
		let layer: Element | null = null;
		let cutAllowed = false;
		// An absolute or fixed element is not clipped by the boxes between it and its containing block.
		let escaping: "absolute" | "fixed" | null = null;
		for (let element: Element | null = parent; element && element !== document.body; element = element.parentElement) {
			const style = getComputedStyle(element);
			if (!layer && (style.position === "absolute" || style.position === "fixed")) layer = element;
			if (style.textOverflow === "ellipsis" || style.webkitLineClamp !== "none" || element.classList.contains("text-clip")) cutAllowed = true;
			if (escaping === "absolute" && style.position !== "static") escaping = null;
			const clipsX = !escaping && style.overflowX !== "visible";
			const clipsY = !escaping && style.overflowY !== "visible";
			if (style.position === "absolute" || style.position === "fixed") escaping = style.position;
			if (!clipsX && !clipsY) continue;
			const clip = element.getBoundingClientRect();
			// A box of one pixel hides its text from the screen on purpose (sr-only).
			if (clip.width <= 1 || clip.height <= 1) boxes = [];
			// A scroll container shows the rest of its text after a scroll, so only a hidden overflow cuts it off.
			const hides = style.overflowX === "hidden" || style.overflowX === "clip";
			if (clipsX && hides && !cutAllowed && boxes.some((box) => box.right - clip.right > MIN_X && clip.right - box.left > MIN_X)) cut.add(`"${label}" is cut off`);
			boxes = boxes
				.map((box) => ({
					left: clipsX ? Math.max(box.left, clip.left) : box.left,
					right: clipsX ? Math.min(box.right, clip.right) : box.right,
					top: clipsY ? Math.max(box.top, clip.top) : box.top,
					bottom: clipsY ? Math.min(box.bottom, clip.bottom) : box.bottom,
				}))
				.filter((box) => box.right > box.left && box.bottom > box.top);
		}
		if (boxes.length > 0) texts.push({ label, layer: layer ?? document.body, boxes });
	}
	const collide = (first: Box, second: Box) => Math.min(first.right, second.right) - Math.max(first.left, second.left) > MIN_X && Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top) > MIN_Y;
	const overlaps: string[] = [];
	texts.forEach((first, index) => {
		for (const second of texts.slice(index + 1)) {
			if (first.layer !== second.layer) continue;
			if (first.boxes.some((firstBox) => second.boxes.some((secondBox) => collide(firstBox, secondBox)))) overlaps.push(`"${first.label}" overlaps "${second.label}"`);
		}
	});
	return [...overlaps, ...cut];
}

/** One error for each frame with a defect. The components page and the note frames are not checked. */
export async function findLayoutProblems(folderPath: string, browserPath: string | undefined): Promise<Problem[]> {
	const server = await startServer({ folderPath, port: 0, watchFiles: false });
	await server.framesScanned();
	const frames = server
		.project()
		.pages.filter((projectPage) => projectPage.name !== COMPONENTS_PAGE)
		.flatMap((projectPage) => projectPage.frames.filter((frame) => !frame.id.startsWith(NOTE_PREFIX)));
	const browser = await launchBrowser(browserPath);
	const problems: Problem[] = [];
	const waiting = frames.values();
	const drawFrames = async () => {
		const browserTab = await browser.newPage({ deviceScaleFactor: 1 });
		for (const frame of waiting) {
			await browserTab.setViewportSize({ width: frame.w, height: frame.h });
			const key = frameKey(frame.pageName, frame.id);
			const encodedKey = encodeURIComponent(key);
			await browserTab.goto(`${server.url}/frame?key=${encodedKey}`);
			await browserTab.evaluate(() => document.fonts.ready);
			const [first, ...rest] = await browserTab.evaluate(textDefects);
			if (!first) continue;
			const more = rest.length > 0 ? ` (and ${rest.length} more)` : "";
			problems.push({ pageName: frame.pageName, line: frame.line, message: `frame "${frame.id}": ${first}${more}`, level: "error" });
		}
	};
	await Promise.all(Array.from({ length: PARALLEL_PAGES }, drawFrames));
	await browser.close();
	server.stop();
	return problems;
}

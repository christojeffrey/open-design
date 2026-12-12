/** Where each rendered box (frame or component set) is on the canvas, and its iframe. */
import type { Path } from "../core/parse";

export type Rect = { x: number; y: number; w: number; h: number };
export type Box = Rect & { root: Path; members?: Path[] };

let boxes: Box[] = [];
const iframes = new Map<Path, HTMLIFrameElement>();

export function setBoxes(next: Box[]): void {
	boxes = next;
}

export function setIframe(root: Path, iframe: HTMLIFrameElement | null): void {
	if (iframe) iframes.set(root, iframe);
	else iframes.delete(root);
}

export function iframeOf(root: Path): HTMLIFrameElement | undefined {
	return iframes.get(root);
}

export function boxFor(path: Path): Box | undefined {
	let best: Box | undefined;
	for (const box of boxes) {
		if (path === box.root || path.startsWith(`${box.root}.`) || box.members?.some((m) => path === m || path.startsWith(`${m}.`))) {
			if (!best || box.root.length > best.root.length) best = box;
		}
	}
	return best;
}

export function elementFor(path: Path): Element | null {
	const box = boxFor(path);
	const doc = box && iframes.get(box.root)?.contentDocument;
	return doc ? doc.querySelector(`[data-node="${path}"]`) : null;
}

/** The rectangle of a node in canvas coordinates. */
export function worldRect(path: Path): Rect | null {
	const box = boxFor(path);
	if (!box) return null;
	if (path === box.root) return { x: box.x, y: box.y, w: box.w, h: box.h };
	const element = elementFor(path);
	if (!element) return null;
	const r = element.getBoundingClientRect();
	if (r.width === 0 && r.height === 0) return null;
	return { x: box.x + r.left, y: box.y + r.top, w: r.width, h: r.height };
}

export function allBoxes(): Box[] {
	return boxes;
}

/** The deepest node with a path under a canvas point, or null. */
export function hitNode(wx: number, wy: number): { path: Path; box: Box } | null {
	const hits = boxes.filter((b) => wx >= b.x && wy >= b.y && wx < b.x + b.w && wy < b.y + b.h);
	const box = hits[hits.length - 1];
	if (!box) return null;
	const doc = iframes.get(box.root)?.contentDocument;
	const element = doc?.elementFromPoint(wx - box.x, wy - box.y);
	// A locked layer is not picked on the canvas: its nearest unlocked parent is.
	let node = element?.closest("[data-node]") ?? null;
	while (node?.closest("[data-locked]")) node = node.closest("[data-locked]")?.parentElement?.closest("[data-node]") ?? null;
	return { path: node?.getAttribute("data-node") ?? box.root, box };
}

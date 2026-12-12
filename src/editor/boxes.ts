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

function boxFor(path: Path): Box | undefined {
	let best: Box | undefined;
	for (const box of boxes) {
		if (path === box.root || path.startsWith(`${box.root}.`) || box.members?.some((mode) => path === mode || path.startsWith(`${mode}.`))) {
			if (!best || box.root.length > best.root.length) best = box;
		}
	}
	return best;
}

export function elementFor(path: Path): Element | null {
	const box = boxFor(path);
	const designTree = box && iframes.get(box.root)?.contentDocument;
	return designTree ? designTree.querySelector(`[data-node="${path}"]`) : null;
}

/** The rectangle of a node in canvas coordinates. */
export function worldRect(path: Path): Rect | null {
	const box = boxFor(path);
	if (!box) return null;
	if (path === box.root) return { x: box.x, y: box.y, w: box.w, h: box.h };
	const element = elementFor(path);
	if (!element) return null;
	const rect = element.getBoundingClientRect();
	if (rect.width === 0 && rect.height === 0) return null;
	return { x: box.x + rect.left, y: box.y + rect.top, w: rect.width, h: rect.height };
}

/** The deepest node with a path under a canvas point, or null. */
export function hitNode(wx: number, wy: number): { path: Path; box: Box } | null {
	const hits = boxes.filter((box) => wx >= box.x && wy >= box.y && wx < box.x + box.w && wy < box.y + box.h);
	const box = hits[hits.length - 1];
	if (!box) return null;
	const designTree = iframes.get(box.root)?.contentDocument;
	const element = designTree?.elementFromPoint(wx - box.x, wy - box.y);
	// A locked layer is not picked on the canvas: its nearest unlocked parent is.
	let node = element?.closest("[data-node]") ?? null;
	while (node?.closest("[data-locked]")) node = node.closest("[data-locked]")?.parentElement?.closest("[data-node]") ?? null;
	return { path: node?.getAttribute("data-node") ?? box.root, box };
}

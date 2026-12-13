/** Where each rendered box (frame or component set) is on the canvas, and the element that holds its content. */
import type { Path } from "../core/parse";

export type Rect = { x: number; y: number; w: number; h: number };
export type Box = Rect & { root: Path; members?: Path[] };

let boxes: Box[] = [];
const hosts = new Map<Path, HTMLElement>();

export function setBoxes(next: Box[]): void {
	boxes = next;
}

export function setHost(root: Path, host: HTMLElement | null): void {
	if (host) hosts.set(root, host);
	else hosts.delete(root);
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
	return box ? (hosts.get(box.root)?.querySelector(`[data-node="${path}"]`) ?? null) : null;
}

/** The rectangle of a node in canvas coordinates. */
export function worldRect(path: Path): Rect | null {
	const box = boxFor(path);
	if (!box) return null;
	if (path === box.root) return { x: box.x, y: box.y, w: box.w, h: box.h };
	const element = elementFor(path);
	const host = hosts.get(box.root);
	if (!element || !host) return null;
	const screenRect = element.getBoundingClientRect();
	if (screenRect.width === 0 && screenRect.height === 0) return null;
	const hostScreenRect = host.getBoundingClientRect();
	const zoom = hostScreenRect.width / box.w;
	const toWorld = (length: number) => Math.round((length / zoom) * 100) / 100;
	return { x: box.x + toWorld(screenRect.left - hostScreenRect.left), y: box.y + toWorld(screenRect.top - hostScreenRect.top), w: toWorld(screenRect.width), h: toWorld(screenRect.height) };
}

/** The deepest node with a path under a canvas point, or null. */
export function hitNode(wx: number, wy: number): { path: Path; box: Box } | null {
	const hits = boxes.filter((box) => wx >= box.x && wy >= box.y && wx < box.x + box.w && wy < box.y + box.h);
	const box = hits[hits.length - 1];
	if (!box) return null;
	const host = hosts.get(box.root);
	const hostRect = host?.getBoundingClientRect();
	const zoom = hostRect ? hostRect.width / box.w : 1;
	const found = hostRect ? host?.ownerDocument.elementFromPoint(hostRect.left + (wx - box.x) * zoom, hostRect.top + (wy - box.y) * zoom) : null;
	const element = found && host?.contains(found) ? found : null;
	// A locked layer is not picked on the canvas: its nearest unlocked parent is.
	let node = element?.closest("[data-node]") ?? null;
	while (node?.closest("[data-locked]")) node = node.closest("[data-locked]")?.parentElement?.closest("[data-node]") ?? null;
	return { path: node?.getAttribute("data-node") ?? box.root, box };
}

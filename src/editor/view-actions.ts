import { getDefaultStore } from "jotai";
import { frameKey } from "../core/frames";
import type { Point } from "../core/geometry";
import { screenBeside } from "../core/notes";
import { isWithin } from "../core/parse";
import { findFrame } from "../core/project";
import { topSelectedPaths } from "./actions";
import { type Rect, bounds, nodeCanvasRect } from "./boxes";
import { layoutPage } from "./layout";
import { type View, currentPageAtom, primarySelectionAtom, projectAtom, currentViewAtom } from "./project.atoms";
import { playFrameKeysAtom, toast } from "./ui.atoms";

const MIN_ZOOM = 0.02;
const MAX_ZOOM = 64;
const MAX_FIT_ZOOM = 4;
const FIT_PADDING = 80;
const store = getDefaultStore();

export function fitView(rect: Rect | null = pageBounds()): void {
	const canvas = canvasScreenRect();
	if (!rect || !canvas || canvas.width === 0) return;
	const widthZoom = (canvas.width - FIT_PADDING * 2) / rect.w;
	const heightZoom = (canvas.height - FIT_PADDING * 2) / rect.h;
	const fittingZoom = Math.min(widthZoom, heightZoom);
	const zoomAtLeastMin = Math.max(MIN_ZOOM, fittingZoom);
	const zoom = Math.min(MAX_FIT_ZOOM, zoomAtLeastMin);
	const x = canvas.width / 2 - (rect.x + rect.w / 2) * zoom;
	const y = canvas.height / 2 - (rect.y + rect.h / 2) * zoom;
	store.set(currentViewAtom, { x, y, zoom });
}

/** The view at a new zoom, with the screen point `point` of the canvas element staying in place. */
export function zoomAboutPoint(view: View, point: Point, zoom: number): View {
	const zoomAtLeastMin = Math.max(MIN_ZOOM, zoom);
	const nextZoom = Math.min(MAX_ZOOM, zoomAtLeastMin);
	const scale = nextZoom / view.zoom;
	return { zoom: nextZoom, x: point.x - (point.x - view.x) * scale, y: point.y - (point.y - view.y) * scale };
}

export function zoomTo(zoom: number): void {
	const canvas = canvasScreenRect();
	const view = store.get(currentViewAtom);
	if (!canvas || !view) return;
	const zoomedView = zoomAboutPoint(view, { x: canvas.width / 2, y: canvas.height / 2 }, zoom);
	store.set(currentViewAtom, zoomedView);
}

/** Moves the view so that a canvas point is in the center, at the current zoom. */
export function centerView(point: Point): void {
	const canvas = canvasScreenRect();
	if (!canvas) return;
	const zoom = store.get(currentViewAtom)?.zoom ?? 1;
	store.set(currentViewAtom, { zoom, x: canvas.width / 2 - point.x * zoom, y: canvas.height / 2 - point.y * zoom });
}

export function zoomBy(factor: number): void {
	const zoom = store.get(currentViewAtom)?.zoom ?? 1;
	zoomTo(zoom * factor);
}

export function fitSelection(): void {
	const rect = selectionBounds();
	fitView(rect);
}

export function startPlay(): void {
	const selection = store.get(primarySelectionAtom);
	const page = store.get(currentPageAtom);
	if (!page) return;
	const frame = page.frames.find((candidateFrame) => selection && isWithin(selection, candidateFrame.path)) ?? page.frames[0];
	if (!frame) return toast("This page has no frame to play", "error");
	const key = frameKey(page.name, frame.id);
	store.set(playFrameKeysAtom, [key]);
}

export function goBackInPlay(): void {
	const frameKeys = store.get(playFrameKeysAtom) ?? [];
	const earlierKeys = frameKeys.length > 1 ? frameKeys.slice(0, -1) : null;
	store.set(playFrameKeysAtom, earlierKeys);
}

export function screenBesidePlayed(offset: number): string | null {
	const project = store.get(projectAtom);
	const key = store.get(playFrameKeysAtom)?.at(-1);
	const frame = key ? findFrame(project, key) : undefined;
	const page = project.pages.find((candidatePage) => candidatePage.name === frame?.pageName);
	const nextFrame = page && frame ? screenBeside(page, frame, offset) : undefined;
	return nextFrame ? frameKey(nextFrame.pageName, nextFrame.id) : null;
}

export function stepInPlay(offset: number): void {
	const key = screenBesidePlayed(offset);
	const frameKeys = store.get(playFrameKeysAtom) ?? [];
	if (key) store.set(playFrameKeysAtom, [...frameKeys, key]);
}

function selectionBounds(): Rect | null {
	const rects = topSelectedPaths()
		.map((path) => nodeCanvasRect(path))
		.filter((rect): rect is Rect => rect !== null);
	return bounds(rects);
}

function canvasScreenRect(): DOMRect | undefined {
	return document.querySelector(".canvas")?.getBoundingClientRect();
}

function pageBounds(): Rect | null {
	const page = store.get(currentPageAtom);
	const project = store.get(projectAtom);
	const { boxes, sections } = layoutPage(page, project);
	return bounds([...boxes, ...sections]);
}

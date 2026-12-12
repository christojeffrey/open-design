import { memo, useCallback, useEffect, useMemo, useState } from "react";
import type { Path } from "../../core/parse";
import type { Rect } from "../boxes";
import { FrameView } from "../FrameView";
import type { Item } from "../layout";
import type { View } from "../store";

/** At most this many iframes load at one time; each one parses its HTML on the main thread. */
const LOADING_LIMIT = 6;
/** A frame shows its content when it is nearer to the view than this many view sizes. */
const MOUNT_MARGIN = 0.5;
/** A frame whose longer side is shorter than this on screen shows as an empty box: its content cannot be read, and hundreds of iframes make the view slow. */
export const MIN_CONTENT_SIZE = 48;
/** Frames mount only after the view has been still this long: rendering a frame takes up to 100 ms, which makes a pan stutter. */
const SETTLE_MILLIS = 120;
/** The time that one animation frame spends rendering the HTML of frames that mount. */
const RENDER_BUDGET_MILLIS = 24;
/** Each live iframe holds about 6 MB. */
const LIVE_LIMIT = 60;

type Props = {
	items: Item[];
	cssVersion: number;
	view: View;
	canvasSize: { w: number; h: number };
	/** The offset of a frame while it moves. */
	offsetOf: (root: Path) => { dx: number; dy: number } | null;
	/** The frames that get their iframe wherever they are: the selection needs it for its outlines. */
	pinnedRoots: Set<Path>;
	onMeasure: (root: Path, width: number, height: number) => void;
};

/**
 * The frames of the page. A frame shows as an empty box until it is near the view and wide enough on screen. Then it gets its
 * iframe. The iframes mount a few at a time, the frames nearest to the center of the view first, so the editor answers while a
 * page with hundreds of frames loads.
 */
export function FrameLayer({ items, cssVersion, view, canvasSize, offsetOf, pinnedRoots, onMeasure }: Props) {
	const [mounted, setMounted] = useState<Set<Path>>(() => new Set());
	const [loaded, setLoaded] = useState<Set<Path>>(() => new Set());
	const [settled, setSettled] = useState(true);
	const itemsByRoot = useMemo(() => new Map(items.map((item) => [item.root, item])), [items]);
	const viewRect = { x: -view.x / view.zoom, y: -view.y / view.zoom, w: canvasSize.w / view.zoom, h: canvasSize.h / view.zoom };
	const nearRect = grow(viewRect, MOUNT_MARGIN);
	// A component or a board sizes to its content, so it always needs its iframe.
	const showsContent = (item: Item) => pinnedRoots.has(item.root) || (overlaps(item, nearRect) && (item.autoSize || Math.max(item.w, item.h) * view.zoom >= MIN_CONTENT_SIZE));

	useEffect(() => {
		setSettled(false);
		const timer = setTimeout(() => setSettled(true), SETTLE_MILLIS);
		return () => clearTimeout(timer);
	}, [view]);

	useEffect(() => {
		if (canvasSize.w === 0 || !settled) return;
		const centerX = viewRect.x + viewRect.w / 2;
		const centerY = viewRect.y + viewRect.h / 2;
		const distance = (item: Item) => Math.hypot(item.x + item.w / 2 - centerX, item.y + item.h / 2 - centerY);
		const live = [...mounted].flatMap((root) => itemsByRoot.get(root) ?? []);
		const idle = live.filter((item) => !showsContent(item)).sort((first, second) => distance(first) - distance(second));
		const idleLimit = Math.max(0, LIVE_LIMIT - (live.length - idle.length));
		const released = new Set(idle.slice(idleLimit).map((item) => item.root));
		const kept = new Set(live.map((item) => item.root).filter((root) => !released.has(root)));
		const waiting = [...itemsByRoot.values()]
			.filter((item) => !kept.has(item.root) && showsContent(item))
			.sort((first, second) => distance(first) - distance(second));
		if (kept.size < mounted.size) {
			setMounted(kept);
			setLoaded(new Set([...loaded].filter((root) => kept.has(root))));
			return;
		}
		const loading = [...kept].filter((root) => !loaded.has(root)).length;
		if (waiting.length === 0 || loading >= LOADING_LIMIT) return;
		// Rendering the HTML of a large frame takes up to 100 ms, so each animation frame renders only a few and the canvas paints in between.
		// The layout keeps the HTML of a frame, so the render that mounts these frames reads it and does not render it again.
		const animationFrame = requestAnimationFrame(() => {
			const deadline = performance.now() + RENDER_BUDGET_MILLIS;
			const ready: Path[] = [];
			for (const item of waiting.slice(0, LOADING_LIMIT - loading)) {
				item.renderHtml();
				ready.push(item.root);
				if (performance.now() > deadline) break;
			}
			setMounted((current) => new Set([...current, ...ready]));
		});
		return () => cancelAnimationFrame(animationFrame);
	}, [itemsByRoot, view, canvasSize, pinnedRoots, mounted, loaded, settled]);

	const onLoaded = useCallback((root: Path) => setLoaded((current) => (current.has(root) ? current : new Set(current).add(root))), []);

	// A pan renders this layer on each step. The frames keep their place in the world, so the list changes only when a frame starts or stops showing its content.
	const shownRoots = items
		.filter(showsContent)
		.map((item) => item.root)
		.join("\n");
	const frames = useMemo(() => {
		const shown = new Set(shownRoots.split("\n"));
		return items.map((item) => {
			const offset = offsetOf(item.root);
			return (
				<CanvasFrame
					key={item.root}
					item={item}
					x={item.x + (offset?.dx ?? 0)}
					y={item.y + (offset?.dy ?? 0)}
					mounted={mounted.has(item.root)}
					showsContent={shown.has(item.root)}
					cssVersion={cssVersion}
					onMeasure={onMeasure}
					onLoaded={onLoaded}
				/>
			);
		});
	}, [items, shownRoots, mounted, cssVersion, offsetOf, onMeasure, onLoaded]);

	return <>{frames}</>;
}

type CanvasFrameProps = {
	item: Item;
	x: number;
	y: number;
	mounted: boolean;
	/** A frame that does not show its content does not draw its iframe, so a pan paints only the frames that show. */
	showsContent: boolean;
	cssVersion: number;
	onMeasure: (root: Path, width: number, height: number) => void;
	onLoaded: (root: Path) => void;
};

const CanvasFrame = memo(function CanvasFrame({ item, x, y, mounted, showsContent, cssVersion, onMeasure, onLoaded }: CanvasFrameProps) {
	const html = useMemo(() => (mounted ? item.renderHtml() : ""), [item, mounted]);
	return (
		<div className={`frame ${item.kind}`} style={{ left: x, top: y, width: item.w, height: item.h, contentVisibility: showsContent ? "visible" : "hidden" }}>
			{mounted && (
				<FrameView
					root={item.root}
					html={html}
					cssVersion={cssVersion}
					width={item.w}
					height={item.h}
					onMeasure={item.autoSize ? (width, height) => onMeasure(item.root, width, height) : undefined}
					onReady={() => onLoaded(item.root)}
				/>
			)}
		</div>
	);
});

function grow(rect: Rect, margin: number): Rect {
	return { x: rect.x - rect.w * margin, y: rect.y - rect.h * margin, w: rect.w * (1 + 2 * margin), h: rect.h * (1 + 2 * margin) };
}

function overlaps(item: Rect | undefined, rect: Rect): boolean {
	if (!item) return false;
	return item.x < rect.x + rect.w && item.x + item.w > rect.x && item.y < rect.y + rect.h && item.y + item.h > rect.y;
}

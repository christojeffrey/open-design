import { memo, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { Path } from "../../core/parse";
import { expandRect, offsetRect, overlaps, positionStyle } from "../boxes";
import type { LayoutBox } from "../layout.types";
import { FrameContent } from "./frame-content";
import type { CanvasFrameProps, FrameLayerProps } from "./frame-layer.types";

/** Each mounted frame parses its HTML on the main thread. */
const MOUNT_LIMIT_PER_ANIMATION_FRAME = 6;
const MOUNT_MARGIN_IN_VIEWS = 0.5;
/** A frame whose longer side is shorter than this on screen shows as an empty box: its content cannot be read, and hundreds of drawn frames make the view slow. */
export const MIN_CONTENT_SIZE = 48;
/** Frames mount only after the view has been still this long: rendering a frame takes up to 100 ms, which makes a pan stutter. */
const STILL_VIEW_MILLIS = 120;
const RENDER_BUDGET_MILLIS = 24;
const MOUNTED_LIMIT = 60;

export function FrameLayer({ boxes, frameWorld, view, canvasSize, movedOffset, pinnedBoxPaths, onMeasure }: FrameLayerProps) {
	const [mountedPaths, setMountedPaths] = useState<Set<Path>>(() => new Set());
	const [isViewStill, setIsViewStill] = useState(true);
	const boxesByPath = useMemo(() => {
		const entries = boxes.map((box) => [box.boxPath, box] as const);
		return new Map(entries);
	}, [boxes]);
	const viewRect = { x: -view.x / view.zoom, y: -view.y / view.zoom, w: canvasSize.w / view.zoom, h: canvasSize.h / view.zoom };
	const nearRect = expandRect(viewRect, MOUNT_MARGIN_IN_VIEWS);
	// A component or a board sizes to its content, so it always needs its content.
	const showsContent = (box: LayoutBox) => pinnedBoxPaths.has(box.boxPath) || (overlaps(box, nearRect) && (box.kind !== "frame" || Math.max(box.w, box.h) * view.zoom >= MIN_CONTENT_SIZE));

	useEffect(() => {
		setIsViewStill(false);
		const timer = setTimeout(() => setIsViewStill(true), STILL_VIEW_MILLIS);
		return () => clearTimeout(timer);
	}, [view]);

	useEffect(() => {
		if (!frameWorld || canvasSize.w === 0 || !isViewStill) return;
		const centerX = viewRect.x + viewRect.w / 2;
		const centerY = viewRect.y + viewRect.h / 2;
		const distanceFromCenter = (box: LayoutBox) => Math.hypot(box.x + box.w / 2 - centerX, box.y + box.h / 2 - centerY);
		const nearerFirst = (first: LayoutBox, second: LayoutBox) => distanceFromCenter(first) - distanceFromCenter(second);
		const mountedBoxes = [...mountedPaths].flatMap((path) => boxesByPath.get(path) ?? []);
		const hiddenBoxes = mountedBoxes.filter((box) => !showsContent(box)).sort(nearerFirst);
		const hiddenLimit = Math.max(0, MOUNTED_LIMIT - (mountedBoxes.length - hiddenBoxes.length));
		const droppedBoxPaths = hiddenBoxes.slice(hiddenLimit).map((box) => box.boxPath);
		const droppedPathSet = new Set(droppedBoxPaths);
		const keptMountedPaths = mountedBoxes.map((box) => box.boxPath).filter((path) => !droppedPathSet.has(path));
		const keptPathSet = new Set(keptMountedPaths);
		const waitingBoxes = [...boxesByPath.values()].filter((box) => !keptPathSet.has(box.boxPath) && showsContent(box)).sort(nearerFirst);
		if (keptPathSet.size < mountedPaths.size) {
			setMountedPaths(keptPathSet);
			return;
		}
		if (waitingBoxes.length === 0) return;
		// Rendering the HTML of a large frame is slow, so each animation frame renders only a few and the canvas paints in between.
		// The layout keeps the HTML of a frame, so the render that mounts these frames reads it and does not render it again.
		const animationFrame = requestAnimationFrame(() => {
			const deadline = performance.now() + RENDER_BUDGET_MILLIS;
			const pathsToMount: Path[] = [];
			for (const box of waitingBoxes.slice(0, MOUNT_LIMIT_PER_ANIMATION_FRAME)) {
				box.renderHtml();
				pathsToMount.push(box.boxPath);
				if (performance.now() > deadline) break;
			}
			setMountedPaths((currentPaths) => new Set([...currentPaths, ...pathsToMount]));
		});
		return () => cancelAnimationFrame(animationFrame);
	}, [boxesByPath, view, canvasSize, pinnedBoxPaths, mountedPaths, isViewStill, frameWorld]);

	// A pan renders this layer on each step. The frames keep their place in the world, so the list changes only when a frame starts or stops showing its content.
	const shownPaths = boxes
		.filter(showsContent)
		.map((box) => box.boxPath)
		.join("\n");
	const canvasFrames = useMemo(() => {
		const shownPathList = shownPaths.split("\n");
		const shownPathSet = new Set(shownPathList);
		return boxes.map((box, stackingOrder) => (
			<CanvasFrame
				key={box.boxPath}
				box={box}
				stackingOrder={stackingOrder}
				offset={movedOffset(box.boxPath)}
				isMounted={mountedPaths.has(box.boxPath)}
				showsContent={shownPathSet.has(box.boxPath)}
				frameWorld={frameWorld}
				onMeasure={onMeasure}
			/>
		));
	}, [boxes, shownPaths, mountedPaths, frameWorld, movedOffset, onMeasure]);

	return <>{canvasFrames}</>;
}

const CanvasFrame = memo(function CanvasFrame({ box, stackingOrder, offset, isMounted, showsContent, frameWorld, onMeasure }: CanvasFrameProps) {
	const html = useMemo(() => (isMounted ? box.renderHtml() : ""), [box, isMounted]);
	const rect = offsetRect(box, offset);
	const reportSize = box.kind !== "frame" ? (width: number, height: number) => onMeasure(box.boxPath, width, height) : undefined;
	const content =
		isMounted && frameWorld
			? createPortal(<FrameContent rootPath={box.boxPath} order={stackingOrder} html={html} rect={rect} showsContent={showsContent} onMeasure={reportSize} />, frameWorld)
			: null;
	const style = { ...positionStyle(rect), contentVisibility: showsContent ? ("visible" as const) : ("hidden" as const) };
	return (
		<div className={`frame ${box.kind}`} data-root={box.boxPath} style={style}>
			{content}
		</div>
	);
});

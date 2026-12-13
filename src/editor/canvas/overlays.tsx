import type { Size } from "../../core/geometry";
import { stringAttribute } from "../../core/parse";
import { nodeAtPath } from "../actions";
import { type Rect, offsetRect, positionStyle } from "../boxes";
import { readLayoutGrid } from "../layout";
import type { CanvasLabelsProps, DistanceOverlaysProps, LayoutGridOverlaysProps, SnapGuidesProps } from "./overlays.types";

export const SECTION_LABEL_OFFSET = 26;
const FRAME_LABEL_OFFSET = 20;
/** The labels sit above their frame, so a frame just below the top edge still shows its label. */
const LABEL_HEIGHT = 30;

export function LayoutGridOverlays({ boxes, page, zoom, projection }: LayoutGridOverlaysProps) {
	const { movedOffset, toScreen, canvasSize } = projection;
	const overlays = boxes.flatMap((box) => {
		const offset = movedOffset(box.boxPath);
		const canvasRect = offsetRect(box, offset);
		const rect = toScreen(canvasRect);
		if (!isOnCanvas(rect, canvasSize)) return [];
		const node = box.kind === "frame" ? nodeAtPath(box.boxPath, page) : undefined;
		const gridAttribute = node ? stringAttribute(node, "grid") : undefined;
		const layoutGrid = readLayoutGrid(gridAttribute);
		if (!layoutGrid) return [];
		const columns = Array.from({ length: layoutGrid.columns }, (_, index) => index);
		const style = { ...positionStyle(rect), paddingLeft: layoutGrid.margin * zoom, paddingRight: layoutGrid.margin * zoom, gap: layoutGrid.gutter * zoom };
		return [{ key: `g${box.boxPath}`, style, columns }];
	});
	return (
		<>
			{overlays.map((overlay) => (
				<div key={overlay.key} className="layout-grid" style={overlay.style}>
					{overlay.columns.map((column) => (
						<span key={column} />
					))}
				</div>
			))}
		</>
	);
}

export function CanvasLabels({ sections, boxes, selectedPaths, hover, projection }: CanvasLabelsProps) {
	const { movedOffset, toScreen, canvasSize } = projection;
	const stateClasses = (path: string) => `${selectedPaths.includes(path) ? " selected" : ""}${hover === path ? " hover" : ""}`;
	const sectionLabels = sections.flatMap((sectionBox) => {
		const offset = movedOffset(sectionBox.path);
		const canvasRect = offsetRect(sectionBox, offset);
		const rect = toScreen(canvasRect);
		if (!isOnCanvas(rect, canvasSize)) return [];
		const maxWidth = Math.max(40, rect.w);
		const className = `section-label${stateClasses(sectionBox.path)}`;
		const style = { left: rect.x, top: rect.y - SECTION_LABEL_OFFSET, maxWidth };
		return [{ path: sectionBox.path, name: sectionBox.name, className, style }];
	});
	const frameLabels = boxes.flatMap((box) => {
		const offset = movedOffset(box.boxPath);
		const canvasRect = offsetRect(box, offset);
		const rect = toScreen(canvasRect);
		if (rect.w < 24 || !isOnCanvas(rect, canvasSize)) return [];
		const className = `frame-label ${box.kind}${stateClasses(box.boxPath)}`;
		const labelPath = box.kind === "board" ? undefined : box.boxPath;
		const style = { left: rect.x, top: rect.y - FRAME_LABEL_OFFSET, maxWidth: rect.w };
		const name = box.kind === "component" ? `❖ ${box.label}` : box.label;
		const subtitle = rect.w > 160 ? box.subtitle : undefined;
		return [{ path: box.boxPath, labelPath, className, style, name, subtitle }];
	});
	return (
		<>
			{sectionLabels.map((label) => (
				<div key={`sl${label.path}`} className={label.className} data-label={label.path} style={label.style}>
					{label.name}
				</div>
			))}
			{frameLabels.map((label) => (
				<div key={`fl${label.path}`} className={label.className} data-label={label.labelPath} style={label.style}>
					<span className="frame-name">{label.name}</span>
					{label.subtitle && <span className="frame-sub">{label.subtitle}</span>}
				</div>
			))}
		</>
	);
}

export function SnapGuides({ guides, toScreen }: SnapGuidesProps) {
	const lines = guides.map((guide) => {
		const length = guide.to - guide.from;
		const canvasLine = guide.axis === "x" ? { x: guide.at, y: guide.from, w: 0, h: length } : { x: guide.from, y: guide.at, w: length, h: 0 };
		const rect = toScreen(canvasLine);
		const style = lineStyle(rect);
		return { className: `guide ${guide.axis}`, style };
	});
	return (
		<>
			{lines.map((line, index) => (
				<div key={index} className={line.className} style={line.style} />
			))}
		</>
	);
}

export function DistanceOverlays({ measures, toScreen }: DistanceOverlaysProps) {
	const lines = measures.map((measure) => {
		const rect = toScreen({ x: measure.x1, y: measure.y1, w: measure.x2 - measure.x1, h: measure.y2 - measure.y1 });
		const className = `measure ${measure.x1 === measure.x2 ? "v" : "h"}`;
		const style = lineStyle(rect);
		const distance = Math.round(measure.label);
		return { className, style, distance };
	});
	return (
		<>
			{lines.map((line, index) => (
				<div key={index} className={line.className} style={line.style}>
					<span>{line.distance}</span>
				</div>
			))}
		</>
	);
}

function lineStyle(rect: Rect) {
	const width = Math.max(1, rect.w);
	const height = Math.max(1, rect.h);
	return { left: rect.x, top: rect.y, width, height };
}

/** A page has hundreds of frames and a pan draws the overlays again on each step, so they leave out what is off screen. */
function isOnCanvas(rect: Rect, canvasSize: Size): boolean {
	return rect.x < canvasSize.w && rect.x + rect.w > 0 && rect.y - LABEL_HEIGHT < canvasSize.h && rect.y + rect.h > 0;
}

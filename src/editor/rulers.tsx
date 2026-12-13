import { useEffect, useRef } from "react";
import { ACCENT_COLOR } from "../core/tokens";
import type { Rect } from "./boxes";
import type { View } from "./project.atoms";
import type { Axis, Extent, RulersProps } from "./rulers.types";

const RULER = 20;
const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000];

/** The top and left rulers. They show canvas coordinates and mark the selection's extent in blue. */
export function Rulers({ view, size, selection }: RulersProps) {
	const top = useRef<HTMLCanvasElement>(null);
	const left = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		if (top.current) draw(top.current, "x", { ...view, x: view.x - RULER }, size.w - RULER, selection);
		if (left.current) draw(left.current, "y", { ...view, y: view.y - RULER }, size.h - RULER, selection);
	});
	return (
		<>
			<canvas ref={top} className="ruler top" style={{ left: RULER }} />
			<canvas ref={left} className="ruler left" style={{ top: RULER }} />
			<div className="ruler-corner" />
		</>
	);
}

function draw(canvas: HTMLCanvasElement, axis: Axis, view: View, length: number, selection: Rect | null): void {
	const context = clearRuler(canvas, axis, length);
	if (!context) return;
	const offset = axis === "x" ? view.x : view.y;
	const toScreen = (value: number) => value * view.zoom + offset;
	const extent = selection ? selectionExtent(selection, axis) : null;
	if (extent) {
		const bandStart = toScreen(extent.start);
		const bandEnd = toScreen(extent.start + extent.length);
		drawSelectionBand(context, axis, bandStart, bandEnd);
	}
	const firstVisible = -offset / view.zoom;
	const lastVisible = (length - offset) / view.zoom;
	const labels = drawTicks(context, axis, view.zoom, firstVisible, lastVisible, toScreen);
	drawTickLabels(context, axis, labels, extent, toScreen);
	if (extent) drawExtentLabels(context, axis, extent, toScreen);
	drawEdgeLine(context, axis, length);
}

function clearRuler(canvas: HTMLCanvasElement, axis: Axis, length: number): CanvasRenderingContext2D | null {
	const devicePixelRatio = window.devicePixelRatio || 1;
	const canvasWidth = axis === "x" ? length : RULER;
	const canvasHeight = axis === "x" ? RULER : length;
	if (canvas.width !== canvasWidth * devicePixelRatio || canvas.height !== canvasHeight * devicePixelRatio) {
		canvas.width = canvasWidth * devicePixelRatio;
		canvas.height = canvasHeight * devicePixelRatio;
		canvas.style.width = `${canvasWidth}px`;
		canvas.style.height = `${canvasHeight}px`;
	}
	const context = canvas.getContext("2d");
	if (!context) return null;
	context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
	context.clearRect(0, 0, canvasWidth, canvasHeight);
	context.fillStyle = "#ffffff";
	context.fillRect(0, 0, canvasWidth, canvasHeight);
	return context;
}

function selectionExtent(selection: Rect, axis: Axis): Extent {
	return axis === "x" ? { start: selection.x, length: selection.w } : { start: selection.y, length: selection.h };
}

function drawSelectionBand(context: CanvasRenderingContext2D, axis: Axis, screenStart: number, screenEnd: number): void {
	context.fillStyle = "rgb(13 153 255 / 0.14)";
	if (axis === "x") context.fillRect(screenStart, 0, screenEnd - screenStart, RULER);
	else context.fillRect(0, screenStart, RULER, screenEnd - screenStart);
}

function drawTicks(context: CanvasRenderingContext2D, axis: Axis, zoom: number, firstVisible: number, lastVisible: number, toScreen: (value: number) => number): { at: number; text: string }[] {
	const step = stepFor(zoom);
	const minorStep = step / (step % 5 === 0 ? 5 : 2);
	const firstTick = Math.floor(firstVisible / minorStep) * minorStep;
	context.strokeStyle = "#c8c8c8";
	context.fillStyle = "#8a8a8a";
	context.font = "9px Inter, ui-sans-serif, system-ui, sans-serif";
	context.lineWidth = 1;
	context.beginPath();
	const labels: { at: number; text: string }[] = [];
	for (let tickValue = firstTick; tickValue <= lastVisible; tickValue += minorStep) {
		const tickScreen = toScreen(tickValue);
		const tickPosition = Math.round(tickScreen) + 0.5;
		const stepCount = tickValue / step;
		const nearestStep = Math.round(stepCount);
		const isMajor = Math.abs(stepCount - nearestStep) < 1e-6;
		const tickLength = isMajor ? 8 : 4;
		if (axis === "x") {
			context.moveTo(tickPosition, RULER);
			context.lineTo(tickPosition, RULER - tickLength);
		} else {
			context.moveTo(RULER, tickPosition);
			context.lineTo(RULER - tickLength, tickPosition);
		}
		if (!isMajor) continue;
		const roundedValue = Math.round(tickValue);
		const text = String(roundedValue);
		labels.push({ at: tickPosition, text });
	}
	context.stroke();
	return labels;
}

/** A tick label near an edge of the selection gives way to the label of that edge. */
function drawTickLabels(context: CanvasRenderingContext2D, axis: Axis, labels: { at: number; text: string }[], extent: Extent | null, toScreen: (value: number) => number): void {
	const edges = extent ? [extent.start, extent.start + extent.length] : [];
	const blockedRanges = edges.map((edge) => {
		const screenPosition = toScreen(edge);
		return { from: screenPosition - 24, to: screenPosition + 24 };
	});
	for (const { at, text } of labels) {
		if (blockedRanges.some(({ from, to }) => at > from && at < to)) continue;
		drawLabel(context, axis, at, text);
	}
}

function drawExtentLabels(context: CanvasRenderingContext2D, axis: Axis, extent: Extent, toScreen: (value: number) => number): void {
	context.fillStyle = ACCENT_COLOR;
	const end = extent.start + extent.length;
	const roundedStart = Math.round(extent.start);
	const roundedEnd = Math.round(end);
	const startText = String(roundedStart);
	const endText = String(roundedEnd);
	const screenStart = toScreen(extent.start);
	const screenEnd = toScreen(end);
	drawLabel(context, axis, screenStart, startText, "end");
	drawLabel(context, axis, screenEnd, endText, "start");
}

function drawEdgeLine(context: CanvasRenderingContext2D, axis: Axis, length: number): void {
	context.strokeStyle = "#e6e6e6";
	context.beginPath();
	if (axis === "x") {
		context.moveTo(0, RULER - 0.5);
		context.lineTo(length, RULER - 0.5);
	} else {
		context.moveTo(RULER - 0.5, 0);
		context.lineTo(RULER - 0.5, length);
	}
	context.stroke();
}

function drawLabel(context: CanvasRenderingContext2D, axis: Axis, at: number, text: string, align: "start" | "end" = "start"): void {
	context.save();
	if (axis === "x") {
		context.textAlign = align === "end" ? "right" : "left";
		context.fillText(text, align === "end" ? at - 3 : at + 3, 10);
	} else {
		context.translate(10, at);
		context.rotate(-Math.PI / 2);
		context.textAlign = align === "end" ? "left" : "right";
		context.fillText(text, align === "end" ? 3 : -3, 0);
	}
	context.restore();
}

function stepFor(zoom: number): number {
	return STEPS.find((step) => step * zoom >= 56) ?? 10000;
}

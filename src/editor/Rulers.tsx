/** The top and left rulers. They show canvas coordinates and mark the selection's extent in blue. */
import { useEffect, useRef } from "react";
import type { Rect } from "./boxes";
import type { View } from "./store";

const RULER = 20;
const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000];

function stepFor(zoom: number): number {
	return STEPS.find((s) => s * zoom >= 56) ?? 10000;
}

function draw(canvas: HTMLCanvasElement, axis: "x" | "y", view: View, length: number, selection: Rect | null) {
	const dpr = window.devicePixelRatio || 1;
	const w = axis === "x" ? length : RULER;
	const h = axis === "x" ? RULER : length;
	if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
		canvas.width = w * dpr;
		canvas.height = h * dpr;
		canvas.style.width = `${w}px`;
		canvas.style.height = `${h}px`;
	}
	const context = canvas.getContext("2d");
	if (!context) return;
	context.setTransform(dpr, 0, 0, dpr, 0, 0);
	context.clearRect(0, 0, w, h);
	context.fillStyle = "#ffffff";
	context.fillRect(0, 0, w, h);

	const offset = axis === "x" ? view.x : view.y;
	const toScreen = (v: number) => v * view.zoom + offset;
	if (selection) {
		const a = toScreen(axis === "x" ? selection.x : selection.y);
		const b = toScreen(axis === "x" ? selection.x + selection.w : selection.y + selection.h);
		context.fillStyle = "rgb(13 153 255 / 0.14)";
		if (axis === "x") context.fillRect(a, 0, b - a, RULER);
		else context.fillRect(0, a, RULER, b - a);
	}

	const step = stepFor(view.zoom);
	const minor = step / (step % 5 === 0 ? 5 : 2);
	const start = Math.floor(-offset / view.zoom / minor) * minor;
	const end = (length - offset) / view.zoom;
	context.strokeStyle = "#c8c8c8";
	context.fillStyle = "#8a8a8a";
	context.font = "9px Inter, ui-sans-serif, system-ui, sans-serif";
	context.lineWidth = 1;
	context.beginPath();
	const labels: { at: number; text: string }[] = [];
	for (let v = start; v <= end; v += minor) {
		const s = Math.round(toScreen(v)) + 0.5;
		const major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
		const tick = major ? 8 : 4;
		if (axis === "x") {
			context.moveTo(s, RULER);
			context.lineTo(s, RULER - tick);
		} else {
			context.moveTo(RULER, s);
			context.lineTo(RULER - tick, s);
		}
		if (major) labels.push({ at: s, text: String(Math.round(v)) });
	}
	context.stroke();
	const blocked: [number, number][] = [];
	if (selection) {
		const a = axis === "x" ? selection.x : selection.y;
		const size = axis === "x" ? selection.w : selection.h;
		for (const v of [a, a + size]) {
			const s = toScreen(v);
			blocked.push([s - 24, s + 24]);
		}
	}
	for (const { at, text } of labels) {
		if (blocked.some(([a, b]) => at > a && at < b)) continue;
		drawLabel(context, axis, at, text);
	}
	if (selection) {
		context.fillStyle = "#0d99ff";
		const a = axis === "x" ? selection.x : selection.y;
		const size = axis === "x" ? selection.w : selection.h;
		drawLabel(context, axis, toScreen(a), String(Math.round(a)), "end");
		drawLabel(context, axis, toScreen(a + size), String(Math.round(a + size)), "start");
	}
	context.strokeStyle = "#e6e6e6";
	context.beginPath();
	if (axis === "x") {
		context.moveTo(0, RULER - 0.5);
		context.lineTo(w, RULER - 0.5);
	} else {
		context.moveTo(RULER - 0.5, 0);
		context.lineTo(RULER - 0.5, h);
	}
	context.stroke();
}

function drawLabel(context: CanvasRenderingContext2D, axis: "x" | "y", at: number, text: string, align: "start" | "end" | "center" = "start") {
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

export function Rulers({ view, width, height, selection }: { view: View; width: number; height: number; selection: Rect | null }) {
	const top = useRef<HTMLCanvasElement>(null);
	const left = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		if (top.current) draw(top.current, "x", { ...view, x: view.x - RULER }, width - RULER, selection);
		if (left.current) draw(left.current, "y", { ...view, y: view.y - RULER }, height - RULER, selection);
	});
	return (
		<>
			<canvas ref={top} className="ruler top" style={{ left: RULER }} />
			<canvas ref={left} className="ruler left" style={{ top: RULER }} />
			<div className="ruler-corner" />
		</>
	);
}

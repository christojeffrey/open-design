/** The top and left rulers. They show canvas coordinates and mark the selection's extent in blue. */
import { useEffect, useRef } from "react";
import type { Rect } from "./boxes";
import type { View } from "./store";

export const RULER = 20;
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
	const ctx = canvas.getContext("2d")!;
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	ctx.clearRect(0, 0, w, h);
	ctx.fillStyle = "#ffffff";
	ctx.fillRect(0, 0, w, h);

	const offset = axis === "x" ? view.x : view.y;
	const toScreen = (v: number) => v * view.zoom + offset;
	if (selection) {
		const a = toScreen(axis === "x" ? selection.x : selection.y);
		const b = toScreen(axis === "x" ? selection.x + selection.w : selection.y + selection.h);
		ctx.fillStyle = "rgb(13 153 255 / 0.14)";
		if (axis === "x") ctx.fillRect(a, 0, b - a, RULER);
		else ctx.fillRect(0, a, RULER, b - a);
	}

	const step = stepFor(view.zoom);
	const minor = step / (step % 5 === 0 ? 5 : 2);
	const start = Math.floor(-offset / view.zoom / minor) * minor;
	const end = (length - offset) / view.zoom;
	ctx.strokeStyle = "#c8c8c8";
	ctx.fillStyle = "#8a8a8a";
	ctx.font = "9px Inter, ui-sans-serif, system-ui, sans-serif";
	ctx.lineWidth = 1;
	ctx.beginPath();
	const labels: { at: number; text: string }[] = [];
	for (let v = start; v <= end; v += minor) {
		const s = Math.round(toScreen(v)) + 0.5;
		const major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
		const tick = major ? 8 : 4;
		if (axis === "x") {
			ctx.moveTo(s, RULER);
			ctx.lineTo(s, RULER - tick);
		} else {
			ctx.moveTo(RULER, s);
			ctx.lineTo(RULER - tick, s);
		}
		if (major) labels.push({ at: s, text: String(Math.round(v)) });
	}
	ctx.stroke();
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
		drawLabel(ctx, axis, at, text);
	}
	if (selection) {
		ctx.fillStyle = "#0d99ff";
		const a = axis === "x" ? selection.x : selection.y;
		const size = axis === "x" ? selection.w : selection.h;
		drawLabel(ctx, axis, toScreen(a), String(Math.round(a)), "end");
		drawLabel(ctx, axis, toScreen(a + size), String(Math.round(a + size)), "start");
	}
	ctx.strokeStyle = "#e6e6e6";
	ctx.beginPath();
	if (axis === "x") {
		ctx.moveTo(0, RULER - 0.5);
		ctx.lineTo(w, RULER - 0.5);
	} else {
		ctx.moveTo(RULER - 0.5, 0);
		ctx.lineTo(RULER - 0.5, h);
	}
	ctx.stroke();
}

function drawLabel(ctx: CanvasRenderingContext2D, axis: "x" | "y", at: number, text: string, align: "start" | "end" | "center" = "start") {
	ctx.save();
	if (axis === "x") {
		ctx.textAlign = align === "end" ? "right" : "left";
		ctx.fillText(text, align === "end" ? at - 3 : at + 3, 10);
	} else {
		ctx.translate(10, at);
		ctx.rotate(-Math.PI / 2);
		ctx.textAlign = align === "end" ? "left" : "right";
		ctx.fillText(text, align === "end" ? 3 : -3, 0);
	}
	ctx.restore();
}

export function Rulers({ view, width, height, selection }: { view: View; width: number; height: number; selection: Rect | null }) {
	const top = useRef<HTMLCanvasElement>(null);
	const left = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		if (top.current) draw(top.current, "x", { ...view, x: view.x - RULER }, width - RULER, selection && { ...selection });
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

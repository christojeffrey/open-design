import { type RefObject, useEffect, useState } from "react";
import { getState } from "../store";
import { isTyping } from "../ui";

type View = { x: number; y: number; zoom: number };

/** Wheel pans the view; pinch or ⌘/Ctrl + wheel zooms at the pointer; Shift + wheel pans sideways. */
export function useWheelNavigation(canvasRef: RefObject<HTMLDivElement | null>, fallbackView: View, setView: (next: View) => void): void {
	useEffect(() => {
		const canvasElement = canvasRef.current;
		if (!canvasElement) return;
		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			const state = getState();
			const latestView = state.views[state.page] ?? fallbackView;
			if (event.ctrlKey || event.metaKey) {
				const rect = canvasElement.getBoundingClientRect();
				const pointerX = event.clientX - rect.left;
				const pointerY = event.clientY - rect.top;
				const zoom = Math.min(64, Math.max(0.02, latestView.zoom * Math.exp(-event.deltaY * 0.01)));
				const scale = zoom / latestView.zoom;
				setView({ zoom, x: pointerX - (pointerX - latestView.x) * scale, y: pointerY - (pointerY - latestView.y) * scale });
			} else if (event.shiftKey && event.deltaX === 0) {
				setView({ ...latestView, x: latestView.x - event.deltaY });
			} else {
				setView({ ...latestView, x: latestView.x - event.deltaX, y: latestView.y - event.deltaY });
			}
		};
		canvasElement.addEventListener("wheel", onWheel, { passive: false });
		return () => canvasElement.removeEventListener("wheel", onWheel);
	});
}

/** Whether Space and Alt are held down: Space pans the canvas, and Alt shows distances. */
export function useHeldKeys(): { space: boolean; alt: boolean } {
	const [space, setSpace] = useState(false);
	const [alt, setAlt] = useState(false);
	useEffect(() => {
		const down = (event: KeyboardEvent) => {
			if (event.code === "Space" && !isTyping()) {
				setSpace(true);
				event.preventDefault();
			}
			if (event.key === "Alt") setAlt(true);
		};
		const up = (event: KeyboardEvent) => {
			if (event.code === "Space") setSpace(false);
			if (event.key === "Alt") setAlt(false);
		};
		const blur = () => {
			setSpace(false);
			setAlt(false);
		};
		window.addEventListener("keydown", down);
		window.addEventListener("keyup", up);
		window.addEventListener("blur", blur);
		return () => {
			window.removeEventListener("keydown", down);
			window.removeEventListener("keyup", up);
			window.removeEventListener("blur", blur);
		};
	}, []);
	return { space, alt };
}

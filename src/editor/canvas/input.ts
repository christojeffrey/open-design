import { getDefaultStore } from "jotai";
import { type RefObject, useEffect, useRef, useState } from "react";
import { type View, currentViewAtom } from "../project.atoms";
import { isTyping } from "../ui";
import { zoomAboutPoint } from "../view-actions";

/** A trackpad pinch arrives as a wheel event with `ctrlKey`, so it zooms like ⌘ or Ctrl with the wheel. */
export function useWheelNavigation(canvasRef: RefObject<HTMLDivElement | null>, fallbackView: View, setView: (nextView: View) => void): void {
	const latestRef = useRef({ fallbackView, setView });
	latestRef.current = { fallbackView, setView };
	useEffect(() => {
		const canvasElement = canvasRef.current;
		if (!canvasElement) return;
		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			const { fallbackView, setView } = latestRef.current;
			const latestView = getDefaultStore().get(currentViewAtom) ?? fallbackView;
			if (event.ctrlKey || event.metaKey) {
				const rect = canvasElement.getBoundingClientRect();
				const pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
				const zoomFactor = Math.exp(-event.deltaY * 0.01);
				const zoomedView = zoomAboutPoint(latestView, pointer, latestView.zoom * zoomFactor);
				setView(zoomedView);
			} else if (event.shiftKey && event.deltaX === 0) {
				setView({ ...latestView, x: latestView.x - event.deltaY });
			} else {
				setView({ ...latestView, x: latestView.x - event.deltaX, y: latestView.y - event.deltaY });
			}
		};
		canvasElement.addEventListener("wheel", onWheel, { passive: false });
		return () => canvasElement.removeEventListener("wheel", onWheel);
	}, [canvasRef]);
}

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

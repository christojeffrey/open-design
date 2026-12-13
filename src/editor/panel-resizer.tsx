import { getDefaultStore } from "jotai";
import { useRef } from "react";
import type { PanelResizerProps } from "./panel-resizer.types";
import { DEFAULT_PREFERENCES, preferencesAtom, setPreferences } from "./prefs.atoms";

export function PanelResizer({ preferenceKey, invert, min, max }: PanelResizerProps) {
	const resizeStart = useRef<{ pointerX: number; width: number } | null>(null);
	return (
		<div
			className="resizer"
			onPointerDown={(event) => {
				event.currentTarget.setPointerCapture(event.pointerId);
				const width = getDefaultStore().get(preferencesAtom)[preferenceKey];
				resizeStart.current = { pointerX: event.clientX, width };
			}}
			onPointerMove={(event) => {
				if (!resizeStart.current) return;
				const distance = event.clientX - resizeStart.current.pointerX;
				const draggedWidth = resizeStart.current.width + (invert ? -distance : distance);
				const atLeastMin = Math.max(min, draggedWidth);
				const clampedWidth = Math.min(max, atLeastMin);
				const width = Math.round(clampedWidth);
				setPreferences({ [preferenceKey]: width });
			}}
			onPointerUp={() => {
				resizeStart.current = null;
			}}
			onDoubleClick={() => setPreferences({ [preferenceKey]: DEFAULT_PREFERENCES[preferenceKey] })}
		/>
	);
}

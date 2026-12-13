import { type CSSProperties, useEffect, useLayoutEffect, useRef } from "react";
import { positionStyle, setHost } from "../boxes";
import { bumpLayout } from "../ui.atoms";
import type { FrameContentProps } from "./frame-content.types";

export function FrameContent({ rootPath, html, order, rect, showsContent, onMeasure }: FrameContentProps) {
	const hostRef = useRef<HTMLDivElement>(null);

	useLayoutEffect(() => {
		setHost(rootPath, hostRef.current);
		return () => setHost(rootPath, null);
	}, [rootPath]);

	useEffect(() => {
		const host = hostRef.current;
		if (!host) return;
		host.innerHTML = html;
		const mode = host.firstElementChild?.getAttribute("data-theme");
		host.className = mode ? `frame-host ${mode}` : "frame-host";
	}, [html]);

	const onMeasureRef = useRef(onMeasure);
	onMeasureRef.current = onMeasure;
	useEffect(() => {
		const host = hostRef.current;
		if (!host) return;
		const reportSize = () => {
			const content = host.firstElementChild;
			if (content && onMeasureRef.current) {
				const width = Math.ceil(content.scrollWidth);
				const height = Math.ceil(content.scrollHeight);
				onMeasureRef.current(width, height);
			}
			bumpLayout();
		};
		const measureContent = () => {
			reportSize();
			// The layout that reportSize forces starts the font downloads, and text in a fallback font has another size.
			host.ownerDocument.fonts.ready.then(reportSize);
		};
		measureContent();
		host.ownerDocument.addEventListener("restyle", measureContent);
		return () => host.ownerDocument.removeEventListener("restyle", measureContent);
	}, [html]);

	const style: CSSProperties = { zIndex: order, ...positionStyle(rect), contentVisibility: showsContent ? "visible" : "hidden" };
	return <div ref={hostRef} data-root={rootPath} style={style} />;
}

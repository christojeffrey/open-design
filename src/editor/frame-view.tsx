import { useEffect, useRef, useState } from "react";
import type { FrameDocumentProps } from "./frame-view.types";
import { bumpLayout } from "./ui.atoms";

/** `href` is relative to the frame shell, `/<folder>/api/frame-shell`. */
export function useStylesheetSwap(frameDocument: Document | null, href: string, onSwap: (frameDocument: Document) => void) {
	useEffect(() => {
		if (!frameDocument) return;
		const link = frameDocument.querySelector<HTMLLinkElement>("link[rel=stylesheet]");
		if (!link || link.href.endsWith(href)) return;
		const nextLink = frameDocument.createElement("link");
		nextLink.rel = "stylesheet";
		nextLink.href = href;
		nextLink.onload = () => {
			link.remove();
			onSwap(frameDocument);
		};
		link.after(nextLink);
	}, [frameDocument, href]);
}

/** The iframe loads once; later renders replace only its body. */
export function FrameDocument({ html, cssVersion, width, height, onClick, onReady }: FrameDocumentProps) {
	const ref = useRef<HTMLIFrameElement>(null);
	const [frameDocument, setFrameDocument] = useState<Document | null>(null);
	const clickRef = useRef(onClick);
	clickRef.current = onClick;
	useEffect(() => {
		if (!frameDocument) return;
		if (frameDocument.body.innerHTML !== html) frameDocument.body.innerHTML = html;
		frameDocument.documentElement.className = frameDocument.body.firstElementChild?.getAttribute("data-theme") ?? "";
		onReady(frameDocument);
		bumpLayout();
	}, [frameDocument, html]);

	useStylesheetSwap(frameDocument, `css?v=${cssVersion}`, bumpLayout);

	useEffect(() => {
		if (!frameDocument) return;
		const forwardClick = (event: MouseEvent) => clickRef.current(event, frameDocument);
		frameDocument.addEventListener("click", forwardClick);
		return () => frameDocument.removeEventListener("click", forwardClick);
	}, [frameDocument]);

	return (
		<iframe
			ref={ref}
			title="frame"
			src="api/frame-shell"
			className="frame-iframe interactive"
			style={{ width, height }}
			onLoad={() => setFrameDocument(ref.current?.contentDocument ?? null)}
		/>
	);
}

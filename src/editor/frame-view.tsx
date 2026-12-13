import { useEffect, useRef, useState } from "react";
import { bumpLayout } from "./ui.atoms";

type Props = {
	html: string;
	cssVersion: number;
	width: number;
	height: number;
	/** Called on a click in the frame, in play mode. */
	onClick?: (event: MouseEvent, frameDocument: Document) => void;
	/** Called after each render of the body. */
	onReady?: (frameDocument: Document) => void;
	interactive?: boolean;
};

export function useStylesheetSwap(frameDocument: Document | null, href: string, onSwap: (frameDocument: Document) => void) {
	useEffect(() => {
		if (!frameDocument) return;
		const link = frameDocument.querySelector<HTMLLinkElement>("link[rel=stylesheet]");
		if (link && !link.href.endsWith(href)) {
			const next = frameDocument.createElement("link");
			next.rel = "stylesheet";
			next.href = href;
			next.onload = () => {
				link.remove();
				onSwap(frameDocument);
			};
			link.after(next);
		}
	}, [frameDocument, href]);
}

/** One frame in its own document, for play mode. The iframe loads once; later renders replace only its body. */
export function FrameView({ html, cssVersion, width, height, onClick, onReady, interactive }: Props) {
	const ref = useRef<HTMLIFrameElement>(null);
	const [frameDocument, setFrameDocument] = useState<Document | null>(null);
	const click = useRef(onClick);
	click.current = onClick;
	useEffect(() => {
		if (!frameDocument) return;
		if (frameDocument.body.innerHTML !== html) frameDocument.body.innerHTML = html;
		frameDocument.documentElement.className = frameDocument.body.firstElementChild?.getAttribute("data-theme") ?? "";
		onReady?.(frameDocument);
		bumpLayout();
	}, [frameDocument, html]);

	useStylesheetSwap(frameDocument, `/api/css?v=${cssVersion}`, bumpLayout);

	useEffect(() => {
		if (!frameDocument) return;
		const handler = (event: MouseEvent) => click.current?.(event, frameDocument);
		frameDocument.addEventListener("click", handler);
		return () => frameDocument.removeEventListener("click", handler);
	}, [frameDocument]);

	return (
		<iframe
			ref={ref}
			title="frame"
			src="/api/frame-shell"
			className={interactive ? "frame-iframe interactive" : "frame-iframe"}
			style={{ width, height }}
			onLoad={() => setFrameDocument(ref.current?.contentDocument ?? null)}
		/>
	);
}

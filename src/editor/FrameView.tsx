import { useEffect, useRef, useState } from "react";
import { bumpLayout } from "./store";

type Props = {
	html: string;
	cssVersion: number;
	width: number;
	height: number;
	/** Called on a click in the frame, in play mode. */
	onClick?: (event: MouseEvent, designTree: Document) => void;
	/** Called after each render of the body. */
	onReady?: (designTree: Document) => void;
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
	const [designTree, setDoc] = useState<Document | null>(null);
	const click = useRef(onClick);
	click.current = onClick;
	useEffect(() => {
		if (!designTree) return;
		if (designTree.body.innerHTML !== html) designTree.body.innerHTML = html;
		designTree.documentElement.className = designTree.body.firstElementChild?.getAttribute("data-theme") ?? "";
		onReady?.(designTree);
		bumpLayout();
	}, [designTree, html]);

	useStylesheetSwap(designTree, `/api/css?v=${cssVersion}`, bumpLayout);

	useEffect(() => {
		if (!designTree) return;
		const handler = (event: MouseEvent) => click.current?.(event, designTree);
		designTree.addEventListener("click", handler);
		return () => designTree.removeEventListener("click", handler);
	}, [designTree]);

	return (
		<iframe
			ref={ref}
			title="frame"
			src="/api/frame-shell"
			className={interactive ? "frame-iframe interactive" : "frame-iframe"}
			style={{ width, height }}
			onLoad={() => {
				const loaded = ref.current?.contentDocument ?? null;
				setDoc(loaded);
				loaded?.fonts.ready.then(() => bumpLayout());
			}}
		/>
	);
}

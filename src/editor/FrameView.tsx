import { useEffect, useRef, useState } from "react";
import { setIframe } from "./boxes";
import { bumpLayout } from "./store";

type Props = {
	html: string;
	cssVersion: number;
	width: number;
	height: number;
	/** The root path of this box, to find its iframe from the overlay. */
	root?: string;
	/** Called with the size of the content, for boxes that size to their content. */
	onMeasure?: (width: number, height: number) => void;
	/** Called on a click in the frame, in play mode. */
	onClick?: (event: MouseEvent, designTree: Document) => void;
	/** Called after each render of the body. */
	onReady?: (designTree: Document) => void;
	interactive?: boolean;
};

/** One rendered box. The iframe loads once; later renders replace only its body. */
export function FrameView({ html, cssVersion, width, height, root, onMeasure, onClick, onReady, interactive }: Props) {
	const ref = useRef<HTMLIFrameElement>(null);
	const [designTree, setDoc] = useState<Document | null>(null);
	const measure = useRef(onMeasure);
	measure.current = onMeasure;
	const click = useRef(onClick);
	click.current = onClick;
	const measureContent = (frameDocument: Document) => {
		const reportSize = () => {
			const content = frameDocument.body.firstElementChild;
			if (content && measure.current) measure.current(Math.ceil(content.scrollWidth), Math.ceil(content.scrollHeight));
			bumpLayout();
		};
		reportSize();
		// The layout that reportSize forces starts the font downloads, and text in a fallback font has another size.
		frameDocument.fonts.ready.then(reportSize);
	};

	useEffect(() => {
		if (root) setIframe(root, ref.current);
		return () => {
			if (root) setIframe(root, null);
		};
	}, [root]);

	useEffect(() => {
		if (!designTree) return;
		if (designTree.body.innerHTML !== html) designTree.body.innerHTML = html;
		designTree.documentElement.className = designTree.body.firstElementChild?.getAttribute("data-theme") ?? "";
		measureContent(designTree);
		onReady?.(designTree);
	}, [designTree, html]);

	useEffect(() => {
		if (!designTree) return;
		const link = designTree.querySelector<HTMLLinkElement>("link[rel=stylesheet]");
		const href = `/api/css?v=${cssVersion}`;
		if (link && !link.href.endsWith(href)) {
			const next = designTree.createElement("link");
			next.rel = "stylesheet";
			next.href = href;
			next.onload = () => {
				link.remove();
				measureContent(designTree);
			};
			link.after(next);
		}
	}, [designTree, cssVersion]);

	useEffect(() => {
		if (!designTree) return;
		const handler = (event: MouseEvent) => click.current?.(event, designTree);
		designTree.addEventListener("click", handler);
		return () => designTree.removeEventListener("click", handler);
	}, [designTree]);

	return (
		<iframe
			ref={ref}
			title={root ?? "frame"}
			src="/api/frame-shell"
			className={interactive ? "frame-iframe interactive" : "frame-iframe"}
			style={{ width, height }}
			onLoad={() => setDoc(ref.current?.contentDocument ?? null)}
		/>
	);
}

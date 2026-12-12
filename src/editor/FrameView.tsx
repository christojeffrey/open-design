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
	onMeasure?: (w: number, h: number) => void;
	/** Called on a click in the frame, in play mode. */
	onClick?: (event: MouseEvent, doc: Document) => void;
	/** Called after each render of the body. */
	onReady?: (doc: Document) => void;
	interactive?: boolean;
};

/** One rendered box. The iframe loads once; later renders replace only its body. */
export function FrameView({ html, cssVersion, width, height, root, onMeasure, onClick, onReady, interactive }: Props) {
	const ref = useRef<HTMLIFrameElement>(null);
	const [doc, setDoc] = useState<Document | null>(null);
	const measure = useRef(onMeasure);
	measure.current = onMeasure;
	const click = useRef(onClick);
	click.current = onClick;

	useEffect(() => {
		if (root) setIframe(root, ref.current);
		return () => {
			if (root) setIframe(root, null);
		};
	}, [root]);

	useEffect(() => {
		if (!doc) return;
		if (doc.body.innerHTML !== html) doc.body.innerHTML = html;
		const content = doc.body.firstElementChild;
		doc.documentElement.className = content?.getAttribute("data-theme") ?? "";
		if (content && measure.current) measure.current(Math.ceil(content.scrollWidth), Math.ceil(content.scrollHeight));
		onReady?.(doc);
		bumpLayout();
	}, [doc, html]);

	useEffect(() => {
		if (!doc) return;
		const link = doc.querySelector<HTMLLinkElement>("link[rel=stylesheet]");
		const href = `/api/css?v=${cssVersion}`;
		if (link && !link.href.endsWith(href)) {
			const next = doc.createElement("link");
			next.rel = "stylesheet";
			next.href = href;
			next.onload = () => {
				link.remove();
				const content = doc.body.firstElementChild;
				if (content && measure.current) measure.current(Math.ceil(content.scrollWidth), Math.ceil(content.scrollHeight));
				bumpLayout();
			};
			link.after(next);
		}
	}, [doc, cssVersion]);

	useEffect(() => {
		if (!doc) return;
		const handler = (event: MouseEvent) => click.current?.(event, doc);
		doc.addEventListener("click", handler);
		return () => doc.removeEventListener("click", handler);
	}, [doc]);

	return (
		<iframe
			ref={ref}
			title={root ?? "frame"}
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

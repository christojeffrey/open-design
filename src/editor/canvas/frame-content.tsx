import { useEffect, useLayoutEffect, useRef } from "react";
import { setHost } from "../boxes";
import { bumpLayout } from "../ui.atoms";

type Props = {
	/** The root path of this box, to find its content from the overlay. */
	root: string;
	html: string;
	/** The content elements mount in load order, so the stacking order is set on each one. */
	order: number;
	x: number;
	y: number;
	width: number;
	height: number;
	showsContent: boolean;
	/** Called with the size of the content, for boxes that size to their content. */
	onMeasure?: (width: number, height: number) => void;
};

export function FrameContent({ root, html, order, x, y, width, height, showsContent, onMeasure }: Props) {
	const ref = useRef<HTMLDivElement>(null);

	useLayoutEffect(() => {
		setHost(root, ref.current);
		return () => setHost(root, null);
	}, [root]);

	useEffect(() => {
		const host = ref.current;
		if (!host) return;
		host.innerHTML = html;
		const theme = host.firstElementChild?.getAttribute("data-theme");
		host.className = theme ? `frame-host ${theme}` : "frame-host";
	}, [html]);

	const measure = useRef(onMeasure);
	measure.current = onMeasure;
	useEffect(() => {
		const host = ref.current;
		if (!host) return;
		const reportSize = () => {
			const content = host.firstElementChild;
			if (content && measure.current) measure.current(Math.ceil(content.scrollWidth), Math.ceil(content.scrollHeight));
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

	return <div ref={ref} data-root={root} style={{ zIndex: order, left: x, top: y, width, height, contentVisibility: showsContent ? "visible" : "hidden" }} />;
}

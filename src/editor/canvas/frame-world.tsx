import { useEffect, useLayoutEffect, useState } from "react";
import { useStylesheetSwap } from "../frame-view";
import type { View } from "../project.atoms";
import { bumpLayout } from "../ui.atoms";

const WORLD_STYLE = ".frame-world{position:absolute;left:0;top:0;transform-origin:0 0}.frame-host{position:absolute;overflow:hidden;container-type:size;contain:layout paint style;color:var(--foreground,currentColor)}";

type Props = {
	cssVersion: number;
	view: View;
	onWorldReady: (world: HTMLElement) => void;
};

export function FrameWorld({ cssVersion, view, onWorldReady }: Props) {
	const [frameDocument, setFrameDocument] = useState<Document | null>(null);
	const [world, setWorld] = useState<HTMLElement | null>(null);
	useStylesheetSwap(frameDocument, `/api/css?v=${cssVersion}&frameUnits=1`, announceRestyle);

	useEffect(() => {
		if (!frameDocument) return;
		const style = frameDocument.createElement("style");
		style.textContent = WORLD_STYLE;
		frameDocument.head.append(style);
		const element = frameDocument.createElement("div");
		element.className = "frame-world";
		frameDocument.body.append(element);
		frameDocument.fonts.addEventListener("loadingdone", () => bumpLayout());
		setWorld(element);
		onWorldReady(element);
	}, [frameDocument]);

	// A layout effect, so the content moves in the same paint as the boxes and the outlines around it.
	useLayoutEffect(() => {
		if (world) world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
	}, [world, view]);

	return <iframe title="frames" src="/api/frame-shell" className="frame-world-iframe" onLoad={(event) => setFrameDocument(event.currentTarget.contentDocument)} />;
}

function announceRestyle(frameDocument: Document) {
	frameDocument.dispatchEvent(new Event("restyle"));
}

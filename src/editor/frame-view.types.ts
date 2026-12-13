export type FrameDocumentProps = {
	html: string;
	cssVersion: number;
	width: number;
	height: number;
	onClick: (event: MouseEvent, frameDocument: Document) => void;
	/** Called after each render of the body. */
	onReady: (frameDocument: Document) => void;
};

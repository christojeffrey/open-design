import type { Path } from "../../core/parse";
import type { Rect } from "../boxes";

export type FrameContentProps = {
	rootPath: Path;
	html: string;
	/** The content elements mount in load order, so the stacking order is set on each one. */
	order: number;
	rect: Rect;
	showsContent: boolean;
	/** Set for boxes that size to their content. */
	onMeasure?: (width: number, height: number) => void;
};

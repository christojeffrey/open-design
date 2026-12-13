import type { Offset, Size } from "../../core/geometry";
import type { Path } from "../../core/parse";
import type { LayoutBox } from "../layout.types";
import type { View } from "../project.atoms";
import type { MoveOffsetLookup } from "./overlays.types";

export type FrameLayerProps = {
	boxes: LayoutBox[];
	frameWorld: HTMLElement | null;
	view: View;
	canvasSize: Size;
	movedOffset: MoveOffsetLookup;
	/** The frames that get their content wherever they are: the selection needs it for its outlines. */
	pinnedBoxPaths: Set<Path>;
	onMeasure: (boxPath: Path, width: number, height: number) => void;
};

export type CanvasFrameProps = {
	box: LayoutBox;
	stackingOrder: number;
	offset: Offset | null;
	isMounted: boolean;
	/** A frame that does not show its content does not draw it, so a pan paints only the frames that show. */
	showsContent: boolean;
	frameWorld: HTMLElement | null;
	onMeasure: (boxPath: Path, width: number, height: number) => void;
};

import type { Offset, Point } from "../../core/geometry";
import type { Path } from "../../core/parse";
import type { Page } from "../../core/project";
import type { Rect } from "../boxes";
import type { Drop } from "./drop-target";
import type { InlineEditor } from "./inline-edit.types";
import type { MoveOffsetLookup } from "./overlays.types";
import type { Edge } from "./resize";
import type { Guide } from "./snap";
import type { LayoutBox, SectionBox } from "../layout.types";

type MoveStart = { path: Path } & Point;

type MoveOffset = { paths: Path[] } & Offset;

export type PanDrag = { kind: "pan"; press: Point; viewAtPress: Point };

export type MarqueeDrag = { kind: "marquee"; press: Point; canvasStart: Point; selectionBeforeDrag: Path[]; rect: Rect | null };

export type MoveDrag = { kind: "move"; press: Point; starts: MoveStart[]; rect: Rect; pastDragThreshold: boolean; duplicate: boolean; offset: MoveOffset | null; guides: Guide[] };

export type ReorderDrag = { kind: "reorder"; press: Point; path: Path; pastDragThreshold: boolean; drop: Drop | null };

export type ResizeDrag = {
	kind: "resize";
	press: Point;
	path: Path;
	edge: Edge;
	rect: Rect;
	/** Null when the layer is not a frame: then the size goes to its classes and it keeps its place. */
	frameOrigin: Point | null;
	resized: Rect | null;
	guides: Guide[];
};

export type CreateDrag = { kind: "create"; press: Point; canvasStart: Point; pastDragThreshold: boolean; rect: Rect | null; guides: Guide[] };

export type Drag = PanDrag | MarqueeDrag | MoveDrag | ReorderDrag | ResizeDrag | CreateDrag;

/** One pointer move of a drag: how far the pointer is from the press on screen, and where it is on the canvas. */
export type PointerMove = Offset & { canvasPoint: Point; pastDragThreshold: boolean; shiftKey: boolean; metaKey: boolean };

/** What the pointer works on: the page on screen and its layout. */
export type CanvasScene = { page: Page | undefined; boxes: LayoutBox[]; sections: SectionBox[]; zoom: number; snaps: boolean };

export type CanvasOverlayInput = {
	page: Page | undefined;
	boxes: LayoutBox[];
	sections: SectionBox[];
	drag: Drag | null;
	hover: Path | null;
	selectedPaths: Path[];
	primaryPath: Path | null;
	isAltHeld: boolean;
	editing: InlineEditor["editing"];
	movedOffset: MoveOffsetLookup;
	toScreen: (rect: Rect) => Rect;
};

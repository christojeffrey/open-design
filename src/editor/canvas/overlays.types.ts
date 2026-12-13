import type { Offset, Size } from "../../core/geometry";
import type { Path } from "../../core/parse";
import type { Page } from "../../core/project";
import type { Rect } from "../boxes";
import type { LayoutBox, SectionBox } from "../layout.types";
import type { Measure } from "./measure";
import type { Guide } from "./snap";

export type MoveOffsetLookup = (boxPath: Path) => Offset | null;

type ToScreen = (rect: Rect) => Rect;

/** How an overlay places canvas rectangles on screen. */
type OverlayProjection = { movedOffset: MoveOffsetLookup; toScreen: ToScreen; canvasSize: Size };

export type LayoutGridOverlaysProps = { boxes: LayoutBox[]; page: Page | undefined; zoom: number; projection: OverlayProjection };

export type CanvasLabelsProps = { sections: SectionBox[]; boxes: LayoutBox[]; selectedPaths: Path[]; hover: Path | null; projection: OverlayProjection };

export type SnapGuidesProps = { guides: Guide[]; toScreen: ToScreen };

export type DistanceOverlaysProps = { measures: Measure[]; toScreen: ToScreen };

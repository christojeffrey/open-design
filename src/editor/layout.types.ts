import type { Path } from "../core/parse";
import type { CanvasBox, Rect } from "./boxes";

export type LayoutBox = CanvasBox & {
	label: string;
	subtitle: string;
	/** Rendering a frame of a large page takes long, so the canvas calls this only for the frames that it shows. */
	renderHtml: () => string;
} & ({ kind: "frame" | "component"; extraRootPaths?: never } | { kind: "board" });

export type SectionBox = Rect & { path: Path; name: string };

export type LayoutGrid = { columns: number; gutter: number; margin: number };

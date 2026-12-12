import { type Path, stringAttribute } from "../../core/parse";
import type { Page } from "../../core/project";
import { pageNode } from "../actions";
import type { Rect } from "../boxes";
import { type Item, type SectionBox, parseGrid } from "../layout";
import type { Measure } from "./measure";
import type { Guide } from "./snap";

/** The offset of a layer while it moves, or null when it does not move. */
export type MovedOffset = (root: Path) => { dx: number; dy: number } | null;
type ToScreen = (rect: Rect) => Rect;

export function box(rect: Rect): React.CSSProperties {
	return { left: rect.x, top: rect.y, width: rect.w, height: rect.h };
}

/** The labels sit above their frame, so a frame just below the top edge still shows its label. */
const LABEL_HEIGHT = 30;

/** Whether a rect on screen touches the canvas. A page has hundreds of frames and a pan draws the overlays again on each step, so they leave out what is off screen. */
function onCanvas(rect: Rect, canvasSize: { w: number; h: number }): boolean {
	return rect.x < canvasSize.w && rect.x + rect.w > 0 && rect.y - LABEL_HEIGHT < canvasSize.h && rect.y + rect.h > 0;
}

export function LayoutGrids({ items, page, moved, toScreen, zoom, canvasSize }: { items: Item[]; page: Page | undefined; moved: MovedOffset; toScreen: ToScreen; zoom: number; canvasSize: { w: number; h: number } }) {
	return (
		<>
			{items.map((item) => {
				const moveOffset = moved(item.root);
				const rect = toScreen({ x: item.x + (moveOffset?.dx ?? 0), y: item.y + (moveOffset?.dy ?? 0), w: item.w, h: item.h });
				if (!onCanvas(rect, canvasSize)) return null;
				const node = item.kind === "frame" ? pageNode(item.root, page) : undefined;
				const grid = parseGrid(node ? stringAttribute(node, "grid") : undefined);
				if (!grid) return null;
				return (
					<div key={`g${item.root}`} className="layout-grid" style={{ ...box(rect), paddingLeft: grid.margin * zoom, paddingRight: grid.margin * zoom, gap: grid.gutter * zoom }}>
						{Array.from({ length: grid.columns }, (_, index) => (
							<span key={index} />
						))}
					</div>
				);
			})}
		</>
	);
}

/** The names above each section and frame, which select it on a click. */
export function CanvasLabels({
	sections,
	items,
	selected,
	hover,
	moved,
	toScreen,
	canvasSize,
}: { sections: SectionBox[]; items: Item[]; selected: Path[]; hover: Path | null; moved: MovedOffset; toScreen: ToScreen; canvasSize: { w: number; h: number } }) {
	return (
		<>
			{sections.map((sectionBox) => {
				const moveOffset = moved(sectionBox.path);
				const rect = toScreen({ x: sectionBox.x + (moveOffset?.dx ?? 0), y: sectionBox.y + (moveOffset?.dy ?? 0), w: sectionBox.w, h: sectionBox.h });
				if (!onCanvas(rect, canvasSize)) return null;
				return (
					<div
						key={`sl${sectionBox.path}`}
						className={`section-label${selected.includes(sectionBox.path) ? " selected" : ""}${hover === sectionBox.path ? " hover" : ""}`}
						data-label={sectionBox.path}
						style={{ left: rect.x, top: rect.y - 26, maxWidth: Math.max(40, rect.w) }}
					>
						{sectionBox.name}
					</div>
				);
			})}
			{items.map((item) => {
				const moveOffset = moved(item.root);
				const rect = toScreen({ x: item.x + (moveOffset?.dx ?? 0), y: item.y + (moveOffset?.dy ?? 0), w: item.w, h: item.h });
				if (rect.w < 24 || !onCanvas(rect, canvasSize)) return null;
				return (
					<div
						key={`fl${item.root}`}
						className={`frame-label ${item.kind}${selected.includes(item.root) ? " selected" : ""}${hover === item.root ? " hover" : ""}`}
						data-label={item.kind === "board" ? undefined : item.root}
						style={{ left: rect.x, top: rect.y - 20, maxWidth: rect.w }}
					>
						<span className="frame-name">{item.kind === "component" ? `❖ ${item.label}` : item.label}</span>
						{rect.w > 160 && item.sub && <span className="frame-sub">{item.sub}</span>}
					</div>
				);
			})}
		</>
	);
}

export function SnapGuides({ guides, toScreen }: { guides: Guide[]; toScreen: ToScreen }) {
	return (
		<>
			{guides.map((guide, index) => {
				const rect = guide.axis === "x" ? toScreen({ x: guide.at, y: guide.from, w: 0, h: guide.to - guide.from }) : toScreen({ x: guide.from, y: guide.at, w: guide.to - guide.from, h: 0 });
				return <div key={index} className={`guide ${guide.axis}`} style={{ left: rect.x, top: rect.y, width: Math.max(1, rect.w), height: Math.max(1, rect.h) }} />;
			})}
		</>
	);
}

export function Distances({ measures, toScreen }: { measures: Measure[]; toScreen: ToScreen }) {
	return (
		<>
			{measures.map((measure, index) => {
				const rect = toScreen({ x: measure.x1, y: measure.y1, w: measure.x2 - measure.x1, h: measure.y2 - measure.y1 });
				return (
					<div key={index} className={`measure ${measure.x1 === measure.x2 ? "v" : "h"}`} style={{ left: rect.x, top: rect.y, width: Math.max(1, rect.w), height: Math.max(1, rect.h) }}>
						<span>{Math.round(measure.label)}</span>
					</div>
				);
			})}
		</>
	);
}

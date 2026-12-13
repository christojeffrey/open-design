import { getDefaultStore } from "jotai";
import type { Point } from "../../core/geometry";
import { type Path, type InsertTarget, isWithin } from "../../core/parse";
import { type Rect, containsPoint, nodeAtPoint } from "../boxes";
import { insertTargetAt } from "./drop-target";
import { pathToSelect } from "./picking";
import { NO_SNAP, type Snap, type SnapLines, findSnap } from "./snap";
import type { CanvasScene } from "./canvas.types";
import type { LayoutBox, SectionBox } from "../layout.types";
import { makePrimary, select, selectedPathsAtom, toggleSelectedPath } from "../project.atoms";
import { eventElement } from "../ui";

const SNAP_PX = 6;

export function boxAt(scene: CanvasScene, boxPath: Path): LayoutBox | undefined {
	return scene.boxes.find((box) => box.boxPath === boxPath);
}

export function sectionAt(scene: CanvasScene, point: Point): SectionBox | undefined {
	return [...scene.sections].reverse().find((sectionBox) => containsPoint(sectionBox, point));
}

/** The container under a point that takes new layers, with the index for that point. */
export function insertTargetAtPoint(scene: CanvasScene, point: Point): InsertTarget | null {
	const hit = nodeAtPoint(point);
	if (!hit || boxAt(scene, hit.canvasBox.boxPath)?.kind !== "frame") return null;
	return insertTargetAt(scene.page, hit.path, point);
}

export function hoverPathAt(scene: CanvasScene, event: React.MouseEvent, point: Point): Path | null {
	const labelPath = eventElement(event.target)?.closest("[data-label]")?.getAttribute("data-label");
	if (labelPath) return labelPath;
	const hit = nodeAtPoint(point);
	if (!hit) return sectionAt(scene, point)?.path ?? null;
	const { boxPath } = hit.canvasBox;
	if (boxAt(scene, boxPath)?.kind === "board") return hit.path;
	return pathToSelect(hit.path, boxPath, { deepest: event.metaKey || event.ctrlKey });
}

export function selectPressedLayer(event: React.PointerEvent | React.MouseEvent, path: Path): Path[] {
	const store = getDefaultStore();
	if (event.shiftKey) toggleSelectedPath(path);
	else if (!store.get(selectedPathsAtom).includes(path)) select(path);
	else makePrimary(path);
	return store.get(selectedPathsAtom);
}

/** Snaps a rectangle to the frames and sections that do not move with it, when snapping is on. */
export function snapOffset(scene: CanvasScene, rect: Rect, movingPaths: Path[], lines: SnapLines): Snap {
	if (!scene.snaps) return NO_SNAP;
	const movesWith = (boxPath: Path) => movingPaths.some((path) => isWithin(boxPath, path) || isWithin(path, boxPath));
	const stillBoxes = scene.boxes.filter((box) => !movesWith(box.boxPath));
	const stillSections = scene.sections.filter((sectionBox) => !movesWith(sectionBox.path));
	const limit = SNAP_PX / scene.zoom;
	return findSnap(rect, [...stillBoxes, ...stillSections], lines, limit);
}

import type { ElementNode, Path } from "../core/parse";

export type LayerRow = { path: Path; node: ElementNode; depth: number; hiddenParent: boolean; open: boolean; hasChildren: boolean };

export type LayerDropTarget = { path: Path; where: "before" | "after" | "inside" };

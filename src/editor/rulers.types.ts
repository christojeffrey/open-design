import type { Size } from "../core/geometry";
import type { Rect } from "./boxes";
import type { View } from "./project.atoms";

export type Axis = "x" | "y";

export type RulersProps = { view: View; size: Size; selection: Rect | null };

/** The part of the selection along one axis, in canvas coordinates. */
export type Extent = { start: number; length: number };

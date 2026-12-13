import type { Axis } from "../../core/classes";
import type { ElementNode, Path } from "../../core/parse";
import type { LayerClasses } from "./fields.types";

export type SectionProps = { layers: LayerClasses };

export type SizeFieldProps = { axis: Axis; layers: LayerClasses };

export type AlignGridProps = { layers: LayerClasses; isColumn: boolean };

export type TypographySectionProps = { layers: LayerClasses; textStyleNames: string[] };

export type ClassListSectionProps = {
	path: Path;
	/** Every class of the layer: an edit keeps the ones that are not chips. */
	classes: string[];
	chipClasses: string[];
	title: string;
	id: string;
};

export type OtherClassesSectionProps = { path: Path; classes: string[] };

export type AttributesSectionProps = { path: Path; node: ElementNode; skip: Set<string> };

export type DesignSectionsProps = { paths: Path[]; node: ElementNode; isFrame?: boolean };

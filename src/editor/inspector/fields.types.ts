import type { PropertyId, SpacingPrefix } from "../../core/classes";
import type { IconName } from "../../core/icons";
import type { Path } from "../../core/parse";
import type { SelectOption } from "../ui.types";

/** The classes on screen and the layers that an edit of them goes to. */
export type LayerClasses = { classes: string[]; paths: Path[] };

export type ColorFieldProps = { layers: LayerClasses; prefix: "text" | "bg" | "border"; id: PropertyId };

export type ColorPickerProps = { anchor: DOMRect; selectedToken?: string; onSelect: (token: string) => void; onClose: () => void };

export type ColorOptionProps = { token: string; color: string; title?: string; isSelected: boolean; onSelect: (token: string) => void };

export type SpacingFieldProps = { id: PropertyId; prefix: SpacingPrefix; icon: IconName; layers: LayerClasses };

export type ChoiceFieldProps = {
	id: PropertyId;
	icon: IconName;
	title: string;
	/** The first option is the default and removes the class. */
	options: SelectOption[];
	layers: LayerClasses;
	/** Replaces the write of the one class. */
	onSelect?: (value: string) => void;
};

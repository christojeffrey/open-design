import type { Path } from "../../core/parse";
import type { Rect } from "../boxes";
import type { useInlineEditor } from "./inline-edit";

export type InlineEdit = { path: Path; value: string } & ({ field: "text"; placedByTool?: boolean } | { field: "name" });

export type InlineEditor = ReturnType<typeof useInlineEditor>;

export type NameInputProps = {
	inlineEditor: InlineEditor;
	/** The frame or section on screen, above whose top left corner the input sits. */
	screenRect: Rect;
	labelHeight: number;
};

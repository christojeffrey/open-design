import type { Rect } from "../boxes";
import type { InlineEditor } from "./inline-edit.types";

export type TextEditorProps = {
	element: HTMLElement | SVGElement;
	screenRect: Rect;
	zoom: number;
	inlineEditor: InlineEditor;
};

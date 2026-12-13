import { useEffect, useLayoutEffect, useRef } from "react";
import type { Rect } from "../boxes";
import type { useInlineEditor } from "./inline-edit";

const COPIED_STYLES = [
	"fontFamily", "fontSize", "fontStyle", "fontWeight", "fontStretch", "fontVariantNumeric", "lineHeight", "letterSpacing", "wordSpacing",
	"color", "textAlign", "textTransform", "textDecoration", "textShadow", "textIndent",
	"padding", "borderWidth", "display", "flexDirection", "alignItems", "justifyContent",
] as const;

/** An element of a frame is from another document, so `instanceof HTMLElement` is false for it. */
export function isStyledElement(element: Element | null): element is HTMLElement | SVGElement {
	return element !== null && "style" in element;
}

type TextEditorProps = {
	/** The element whose text is edited. Its own text is hidden while the editor is open. */
	element: HTMLElement | SVGElement;
	screenRect: Rect;
	zoom: number;
	inlineEditor: ReturnType<typeof useInlineEditor>;
};

/** Edits the text of a layer with the look that the text has in its frame. */
export function TextEditor({ element, screenRect, zoom, inlineEditor }: TextEditorProps) {
	const { editing, setEditing, commit, cancel } = inlineEditor;
	const value = editing?.value ?? "";
	const editorRef = useRef<HTMLDivElement>(null);

	useLayoutEffect(() => {
		// The fill color hides the glyphs and keeps `color`, which the editor copies.
		element.style.setProperty("-webkit-text-fill-color", "transparent");
		return () => {
			element.style.removeProperty("-webkit-text-fill-color");
		};
	}, [element]);

	// React must not render the text of an editable element, or the caret jumps to the start on each key.
	useEffect(() => {
		const editor = editorRef.current;
		if (!editor) return;
		editor.textContent = value;
		editor.focus();
		getSelection()?.selectAllChildren(editor);
	}, []);

	const computedStyle = getComputedStyle(element);
	const copiedStyle: Record<string, string> = {};
	for (const property of COPIED_STYLES) copiedStyle[property] = computedStyle[property];

	const textRange = element.ownerDocument.createRange();
	textRange.selectNodeContents(element);
	const isSingleLine = textRange.getClientRects().length <= 1;
	const width = screenRect.w / zoom;
	const size = isSingleLine ? { minWidth: width, whiteSpace: "nowrap" as const } : { width };

	return (
		<div
			ref={editorRef}
			className="inline-edit inline-text"
			contentEditable="plaintext-only"
			suppressContentEditableWarning
			style={{ ...copiedStyle, ...size, left: screenRect.x, top: screenRect.y, minHeight: screenRect.h / zoom, transform: `scale(${zoom})`, outlineWidth: 1.5 / zoom }}
			onInput={(event) => {
				const typed = (event.currentTarget.textContent ?? "").replaceAll("\n", " ");
				if (editing) setEditing({ ...editing, value: typed });
			}}
			onKeyDown={(event) => {
				if (event.key === "Enter") {
					event.preventDefault();
					commit();
				}
				if (event.key === "Escape") cancel();
				event.stopPropagation();
			}}
			onBlur={commit}
			onPointerDown={(event) => event.stopPropagation()}
		/>
	);
}

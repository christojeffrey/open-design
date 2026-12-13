/** Editing on the canvas itself: the text of a layer, and the name of a frame or section. */
import { getDefaultStore, useAtomValue } from "jotai";
import { useEffect, useState } from "react";
import { setAttribute, setText } from "../../core/edit";
import { type Path, elementText } from "../../core/parse";
import type { Page } from "../../core/project";
import { pageNode } from "../actions";
import { type Rect, worldRect } from "../boxes";
import { edit, undo } from "../page-edits";
import { textEditRequestAtom } from "../ui.atoms";
import { box } from "./overlays";

type InlineEdit = {
	path: Path;
	value: string;
	field: "text" | "name";
	placedByTool?: boolean;
};

export function useInlineEditor(page: Page | undefined, layoutVersion: number) {
	const [editing, setEditing] = useState<InlineEdit | null>(null);
	const textEditRequestPath = useAtomValue(textEditRequestAtom);

	// A layer that a tool made can be edited only when its frame has drawn it.
	useEffect(() => {
		if (!textEditRequestPath) return;
		const node = pageNode(textEditRequestPath, page);
		const text = node ? elementText(node) : undefined;
		if (text !== undefined && worldRect(textEditRequestPath)) {
			setEditing({ path: textEditRequestPath, value: text, field: "text", placedByTool: true });
			getDefaultStore().set(textEditRequestAtom, null);
		}
	}, [textEditRequestPath, layoutVersion]);

	const commit = () => {
		if (!editing) return;
		const { path, value, field, placedByTool } = editing;
		setEditing(null);
		if (placedByTool && !value.trim()) {
			undo();
			return;
		}
		edit((text) => (field === "text" ? setText(text, path, value) : value ? setAttribute(text, path, "name", value) : text), undefined, { joinLastUndoStep: placedByTool });
	};

	const cancel = () => {
		if (editing?.placedByTool && !editing.value.trim()) undo();
		setEditing(null);
	};

	return { editing, setEditing, commit, cancel };
}

type NameInputProps = {
	inlineEditor: ReturnType<typeof useInlineEditor>;
	/** The frame or section on screen, above whose top left corner the input sits. */
	screenRect: Rect;
	labelHeight: number;
};

export function NameInput({ inlineEditor, screenRect, labelHeight }: NameInputProps) {
	const { editing, setEditing, commit, cancel } = inlineEditor;
	if (!editing) return null;
	return (
		<input
			className="inline-edit"
			autoFocus
			onFocus={(event) => event.currentTarget.select()}
			value={editing.value}
			style={box({ x: screenRect.x, y: screenRect.y - labelHeight, w: Math.max(200, Math.min(screenRect.w, 400)), h: 22 })}
			onChange={(event) => setEditing({ ...editing, value: event.target.value })}
			onKeyDown={(event) => {
				if (event.key === "Enter") commit();
				if (event.key === "Escape") cancel();
				event.stopPropagation();
			}}
			onBlur={commit}
			onPointerDown={(event) => event.stopPropagation()}
		/>
	);
}

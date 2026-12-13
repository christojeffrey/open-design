import { getDefaultStore, useAtomValue } from "jotai";
import { useEffect, useState } from "react";
import { setAttribute, setText } from "../../core/edit";
import { elementText } from "../../core/parse";
import type { Page } from "../../core/project";
import { nodeAtPath } from "../actions";
import { nodeCanvasRect, positionStyle } from "../boxes";
import { edit, undo } from "../page-edits";
import { newLayerTextEditAtom } from "../ui.atoms";
import type { InlineEdit, NameInputProps } from "./inline-edit.types";

export function useInlineEditor(page: Page | undefined, layoutVersion: number) {
	const [editing, setEditing] = useState<InlineEdit | null>(null);
	const textEditRequestPath = useAtomValue(newLayerTextEditAtom);

	// A layer that a tool made can be edited only when its frame has drawn it.
	useEffect(() => {
		if (!textEditRequestPath) return;
		const node = nodeAtPath(textEditRequestPath, page);
		const text = node ? elementText(node) : undefined;
		if (text === undefined || !nodeCanvasRect(textEditRequestPath)) return;
		setEditing({ path: textEditRequestPath, value: text, field: "text", placedByTool: true });
		getDefaultStore().set(newLayerTextEditAtom, null);
	}, [textEditRequestPath, layoutVersion]);

	const commit = () => {
		if (!editing) return;
		const { path, value, field } = editing;
		const placedByTool = editing.field === "text" && editing.placedByTool;
		setEditing(null);
		if (placedByTool && !value.trim()) {
			undo();
			return;
		}
		edit((text) => (field === "text" ? setText(text, path, value) : value ? setAttribute(text, path, "name", value) : text), undefined, { joinLastUndoStep: placedByTool });
	};

	const cancel = () => {
		if (editing?.field === "text" && editing.placedByTool && !editing.value.trim()) undo();
		setEditing(null);
	};

	return { editing, setEditing, commit, cancel };
}

export function NameInput({ inlineEditor, screenRect, labelHeight }: NameInputProps) {
	const { editing, setEditing, commit, cancel } = inlineEditor;
	if (!editing) return null;
	const cappedWidth = Math.min(screenRect.w, 400);
	const width = Math.max(200, cappedWidth);
	const style = positionStyle({ x: screenRect.x, y: screenRect.y - labelHeight, w: width, h: 22 });
	return (
		<input
			className="inline-edit"
			autoFocus
			onFocus={(event) => event.currentTarget.select()}
			value={editing.value}
			style={style}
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

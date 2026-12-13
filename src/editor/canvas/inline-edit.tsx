/** Editing on the canvas itself: the text of a layer, and the name of a frame or section. */
import { getDefaultStore, useAtomValue } from "jotai";
import { useEffect, useState } from "react";
import { setAttribute, setText } from "../../core/edit";
import { type Path, elementText } from "../../core/parse";
import type { Page } from "../../core/project";
import { pageNode } from "../actions";
import { type Rect, worldRect } from "../boxes";
import { edit, undo } from "../page-edits";
import { editingTextAtom, layoutVersionAtom } from "../ui.atoms";
import { box } from "./overlays";

export type InlineEdit = {
	path: Path;
	value: string;
	attribute: "text" | "name";
	/** A tool just placed the text, so its edit joins the insert in one undo step. */
	fresh?: boolean;
};

export function useInlineEdit(page: Page | undefined) {
	const [editing, setEditing] = useState<InlineEdit | null>(null);
	const editingText = useAtomValue(editingTextAtom);
	const layoutVersion = useAtomValue(layoutVersionAtom);

	// A layer that a tool made can be edited only when its frame has drawn it.
	useEffect(() => {
		if (!editingText) return;
		const node = pageNode(editingText, page);
		const text = node ? elementText(node) : undefined;
		if (text !== undefined && worldRect(editingText)) {
			setEditing({ path: editingText, value: text, attribute: "text", fresh: true });
			getDefaultStore().set(editingTextAtom, null);
		}
	}, [editingText, layoutVersion]);

	const commit = () => {
		if (!editing) return;
		const { path, value, attribute, fresh } = editing;
		setEditing(null);
		if (fresh && !value.trim()) {
			undo();
			return;
		}
		edit((text) => (attribute === "text" ? setText(text, path, value) : value ? setAttribute(text, path, "name", value) : text), undefined, { joinLastUndoStep: fresh });
	};

	const cancel = () => {
		if (editing?.fresh && !editing.value.trim()) undo();
		setEditing(null);
	};

	return { editing, setEditing, commit, cancel };
}

type NameInputProps = {
	inlineEdit: ReturnType<typeof useInlineEdit>;
	/** The frame or section on screen, above whose top left corner the input sits. */
	screenRect: Rect;
	labelHeight: number;
};

export function NameInput({ inlineEdit, screenRect, labelHeight }: NameInputProps) {
	const { editing, setEditing, commit, cancel } = inlineEdit;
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

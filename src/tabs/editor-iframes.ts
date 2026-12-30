/** The loaded editors, by folder name. */
export const editorIframes = new Map<string, HTMLIFrameElement>();

/** The editor listens for its shortcuts in its own window. */
export function focusEditor(folderName: string): void {
	editorIframes.get(folderName)?.contentWindow?.focus();
}

export async function saveOpenEditsInEditor(folderName: string): Promise<boolean> {
	const saveOpenEdits = editorIframes.get(folderName)?.contentWindow?.saveOpenEdits;
	// A tab that was never shown has no editor, so it has no edits.
	return saveOpenEdits ? saveOpenEdits() : true;
}

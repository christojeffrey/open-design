import { type ElementNode, elementText, hasAttribute, stringAttribute, walk } from "./parse";
import type { Page, Project } from "./project";
import type { Frame, Problem } from "./render";

type Note = { id: string; text: string; pageName: string; line: number };

/** The screen `offset` places after `frame` in its section, in the order of the file. */
export function screenBeside(page: Page, frame: Frame, offset: number): Frame | undefined {
	const screens = page.frames.filter((pageFrame) => pageFrame.sectionPath === frame.sectionPath);
	return screens[screens.indexOf(frame) + offset];
}

/** `note-ids="SC-12 SC-13"` names two notes. */
export function parseNoteIds(attribute: string): string[] {
	return attribute.split(/\s+/).filter(Boolean);
}

/** A note has one id in the whole folder, so any page can point to it. */
export function noteTextsById(project: Project): Map<string, string> {
	const entries = project.pages.flatMap(pageNotes).map((note) => [note.id, note.text] as const);
	return new Map(entries);
}

export function unknownNoteProblems(page: Page, node: ElementNode, texts: Map<string, string>): Problem[] {
	const noteIds = parseNoteIds(stringAttribute(node, "note-ids") ?? "");
	return noteIds
		.filter((noteId) => !texts.has(noteId))
		.map((noteId) => ({ pageName: page.name, line: node.line, message: `note "${noteId}" has no text in a <Frame notes>`, level: "error" }));
}

export function repeatedNoteProblems(project: Project): Problem[] {
	const firstNotes = new Map<string, Note>();
	const problems: Problem[] = [];
	for (const note of project.pages.flatMap(pageNotes)) {
		const firstNote = firstNotes.get(note.id);
		if (firstNote) problems.push({ pageName: note.pageName, line: note.line, message: `note "${note.id}" is also in ${firstNote.pageName}, line ${firstNote.line}`, level: "error" });
		else firstNotes.set(note.id, note);
	}
	return problems;
}

/** Each layer with an id and a text in a `<Frame notes>` is one note. */
function pageNotes(page: Page): Note[] {
	const notes: Note[] = [];
	const addNote = (node: ElementNode) => {
		const id = stringAttribute(node, "id");
		const text = elementText(node);
		if (id && text) notes.push({ id, text, pageName: page.name, line: node.line });
	};
	for (const frame of page.frames) if (hasAttribute(frame.node, "notes")) walk(frame.node.children, addNote);
	return notes;
}

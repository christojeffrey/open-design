import { useEffect, useState } from "react";
import { noteTextsById, parseNoteIds } from "../core/notes";
import type { Project } from "../core/project";

const NOTE_WIDTH = 320;
const NOTE_GAP = 10;
/** Below this part of the stage, a note opens above its layer. */
const LOW_PART = 0.65;

type NoteMark = { noteIds: string[]; left: number; top: number; right: number; bottom: number };

type PlayNotesProps = { project: Project; frameDocument: Document; scale: number; stageHeight: number };

/** A dot on each layer that has a note. The text opens next to the layer under the pointer. */
export function PlayNotes({ project, frameDocument, scale, stageHeight }: PlayNotesProps) {
	const { marks, openMark } = useNoteMarks(frameDocument, scale);
	const texts = noteTextsById(project);
	return (
		<div className="play-notes">
			{marks.map((mark) => (
				<span key={`${mark.noteIds.join(" ")} ${mark.left} ${mark.top}`} className="note-dot" style={{ left: mark.left, top: mark.top }} />
			))}
			{openMark && <OpenNote mark={openMark} texts={texts} stageHeight={stageHeight} />}
		</div>
	);
}

function OpenNote({ mark, texts, stageHeight }: { mark: NoteMark; texts: Map<string, string>; stageHeight: number }) {
	const left = mark.left > NOTE_WIDTH ? mark.right - NOTE_WIDTH : mark.left;
	const isLow = mark.bottom > stageHeight * LOW_PART;
	const vertical = isLow ? { bottom: stageHeight - mark.top + NOTE_GAP } : { top: mark.bottom + NOTE_GAP };
	return (
		<>
			<span className="note-outline" style={{ left: mark.left, top: mark.top, width: mark.right - mark.left, height: mark.bottom - mark.top }} />
			<div className="note-text" style={{ width: NOTE_WIDTH, left, ...vertical }}>
				{mark.noteIds.map((noteId) => (
					<p key={noteId}>
						<small>{noteId}</small>
						{texts.get(noteId)}
					</p>
				))}
			</div>
		</>
	);
}

function useNoteMarks(frameDocument: Document, scale: number) {
	const [marks, setMarks] = useState<NoteMark[]>([]);
	const [openMark, setOpenMark] = useState<NoteMark | null>(null);
	useEffect(() => {
		const measure = () => {
			const notedElements = [...frameDocument.querySelectorAll("[data-note-ids]")];
			const allMarks = notedElements.map((element) => noteMark(element, scale));
			setMarks(allMarks.filter((mark) => mark.right > mark.left));
		};
		const onPointerMove = (event: PointerEvent) => {
			const view = frameDocument.defaultView;
			const notedElement = view && event.target instanceof view.Element ? event.target.closest("[data-note-ids]") : null;
			setOpenMark(notedElement ? noteMark(notedElement, scale) : null);
		};
		const onPointerLeave = () => setOpenMark(null);
		measure();
		frameDocument.fonts.ready.then(measure);
		frameDocument.addEventListener("pointermove", onPointerMove);
		frameDocument.documentElement.addEventListener("pointerleave", onPointerLeave);
		return () => {
			frameDocument.removeEventListener("pointermove", onPointerMove);
			frameDocument.documentElement.removeEventListener("pointerleave", onPointerLeave);
		};
	}, [frameDocument, scale]);
	return { marks, openMark };
}

function noteMark(element: Element, scale: number): NoteMark {
	const rect = element.getBoundingClientRect();
	const noteIds = parseNoteIds(element.getAttribute("data-note-ids") ?? "");
	return { noteIds, left: rect.left * scale, top: rect.top * scale, right: rect.right * scale, bottom: rect.bottom * scale };
}

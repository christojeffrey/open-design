import { getDefaultStore, useAtomValue } from "jotai";
import { useEffect, useRef, useState } from "react";
import type { Comment } from "../core/comments";
import type { Point } from "../core/geometry";
import type { Frame } from "../core/render";
import { COMMENT_CURSOR, CommentPin, CommentThreadPopover, NewCommentPopover, closeThread, popoverPosition, usePageComments } from "./comments";
import { commentThreadAtom, setTool, toolAtom } from "./ui.atoms";

const CLOSED_QUESTION_GAP = 10;
const STACKED_PIN_STEP = 20;
const store = getDefaultStore();

type PlayCommentsProps = { frame: Frame; frameDocument: Document; html: string; scale: number };

/** The pins of the played frame. With the comment tool, a click on the frame starts a comment in place of a link. */
export function PlayComments({ frame, frameDocument, html, scale }: PlayCommentsProps) {
	const { pageName } = frame;
	const comments = usePageComments(pageName);
	const thread = useAtomValue(commentThreadAtom);
	const isPlacing = useAtomValue(toolAtom) === "comment";
	const openQuestion = useOpenQuestion(frameDocument, html);
	useEffect(() => closeThread, []);

	const stageSize = { w: frame.w * scale, h: frame.h * scale };
	const openId = thread && "id" in thread && thread.pageName === pageName ? thread.id : null;
	const frameComments = comments.filter((comment) => comment.frame === frame.id && (comment.status === "open" || comment.id === openId));
	const pins = frameComments.map((comment, index) => {
		const summary = comment.question && comment.question !== openQuestion ? findSummary(frameDocument, comment.question) : null;
		const earlierOnSummary = frameComments.slice(0, index).filter((earlier) => earlier.question === comment.question).length;
		const position = summary ? besideSummary(summary, scale, earlierOnSummary) : { x: comment.x * scale, y: comment.y * scale };
		return { comment, position };
	});
	const openPin = pins.find((pin) => pin.comment.id === openId);
	const draft = thread && !("id" in thread) && thread.frame === frame.id ? thread : null;
	const draftPin = draft && { x: draft.x * scale, y: draft.y * scale };

	const togglePin = (comment: Comment) => {
		const summary = comment.question ? findSummary(frameDocument, comment.question) : null;
		summary?.parentElement?.setAttribute("open", "");
		store.set(commentThreadAtom, comment.id === openId ? null : { pageName, id: comment.id });
	};
	const placeAt = (point: Point) => {
		setTool("move");
		store.set(commentThreadAtom, { pageName, frame: frame.id, x: point.x / scale, y: point.y / scale, question: openQuestion });
	};

	return (
		<div className="play-comments">
			{isPlacing && (
				<div
					className="play-comment-target"
					style={{ cursor: COMMENT_CURSOR }}
					onPointerDown={(event) => {
						// The default action of this press takes the focus from the text box that the comment opens.
						event.preventDefault();
						placeAt({ x: event.nativeEvent.offsetX, y: event.nativeEvent.offsetY });
					}}
				/>
			)}
			{pins.map(({ comment, position }) => (
				<CommentPin key={comment.id} comment={comment} position={position} isOpen={comment.id === openId} onClick={() => togglePin(comment)} />
			))}
			{draft && draftPin && <NewCommentPopover draft={draft} pin={draftPin} position={popoverPosition(draftPin, stageSize)} />}
			{openPin && <CommentThreadPopover pageName={pageName} comment={openPin.comment} position={popoverPosition(openPin.position, stageSize)} />}
		</div>
	);
}

/** The summary of the open `<details>`. An edit of the frame replaces its body, so the question is opened again. */
function useOpenQuestion(frameDocument: Document, html: string): string | null {
	const [openQuestion, setOpenQuestion] = useState<string | null>(null);
	const lastQuestion = useRef<string | null>(null);
	useEffect(() => {
		const readQuestion = () => {
			const summary = frameDocument.querySelector("details[open] > summary");
			lastQuestion.current = summary ? questionText(summary) : null;
			setOpenQuestion(lastQuestion.current);
		};
		const earlierSummary = lastQuestion.current ? findSummary(frameDocument, lastQuestion.current) : null;
		earlierSummary?.parentElement?.setAttribute("open", "");
		readQuestion();
		// A toggle event does not bubble.
		frameDocument.addEventListener("toggle", readQuestion, true);
		return () => frameDocument.removeEventListener("toggle", readQuestion, true);
	}, [frameDocument, html]);
	return openQuestion;
}

function findSummary(frameDocument: Document, question: string): Element | null {
	const summaries = [...frameDocument.querySelectorAll("details > summary")];
	return summaries.find((summary) => questionText(summary) === question) ?? null;
}

/** The same text as in the comments file, which has no double quote in an attribute. */
function questionText(summary: Element): string {
	return (summary.textContent ?? "").replace(/\s+/g, " ").trim().replace(/"/g, "'");
}

function besideSummary(summary: Element, scale: number, pinsBefore: number): Point {
	const rect = summary.getBoundingClientRect();
	return { x: rect.right * scale + CLOSED_QUESTION_GAP + pinsBefore * STACKED_PIN_STEP, y: rect.bottom * scale };
}

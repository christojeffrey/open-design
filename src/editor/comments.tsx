import { getDefaultStore, useAtomValue } from "jotai";
import { useMemo, useState } from "react";
import { type Comment, addComment, addReply, formatLocalTime, deleteThread, isFrameGone, readComments, setCommentStatus } from "../core/comments";
import type { Point, Size } from "../core/geometry";
import type { Rect } from "./boxes";
import type {
	CommentComposerProps,
	CommentLayerProps,
	CommentMessageProps,
	CommentPinProps,
	CommentPopoverProps,
	CommentRowProps,
	CommentThreadPopoverProps,
	NewCommentPopoverProps,
} from "./comments.types";
import { layoutPage } from "./layout";
import type { LayoutBox } from "./layout.types";
import { saveComments } from "./page-edits";
import { commentAuthorAtom, commentTextsAtom, pageNameAtom, pagesAtom, projectAtom, selectedPathsAtom, currentViewAtom, findPage } from "./project.atoms";
import { type DraftComment, commentThreadAtom, playFrameKeysAtom } from "./ui.atoms";
import { Checkbox, Icon, IconButton } from "./ui";
import { centerView } from "./view-actions";

// The MessageCircle icon of the toolbar. The click point is the tip of its tail.
const CURSOR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="white" stroke="#1e1e1e" stroke-width="2" stroke-linejoin="round"><path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"/></svg>`;
export const COMMENT_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(CURSOR_SVG)}") 3 21, crosshair`;

const POPOVER_WIDTH = 280;
const POPOVER_MIN_HEIGHT = 240;
const store = getDefaultStore();

/** Starts a comment at a canvas point: in the frame under the point, or on the canvas. */
export function startCommentAt(point: Point, boxes: LayoutBox[]): void {
	const pageName = store.get(pageNameAtom);
	const frameBoxes = frameBoxesById(pageName, boxes);
	const hit = [...frameBoxes].reverse().find(([, box]) => point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h);
	const draft: DraftComment = hit ? { pageName, frame: hit[0], x: point.x - hit[1].x, y: point.y - hit[1].y } : { pageName, frame: null, x: point.x, y: point.y };
	store.set(commentThreadAtom, draft);
}

/** The pins of the page and the open thread. Drawn over the canvas in screen space. */
export function CommentLayer({ boxes, toScreen, canvasSize }: CommentLayerProps) {
	const pageName = useAtomValue(pageNameAtom);
	const thread = useAtomValue(commentThreadAtom);
	const isPlaying = useAtomValue(playFrameKeysAtom) !== null;
	const comments = usePageComments(pageName);
	if (isPlaying) return null;
	const frameBoxes = frameBoxesById(pageName, boxes);
	const openId = thread && thread.pageName === pageName && "id" in thread ? thread.id : null;
	const screenPoint = (point: Point) => toScreen({ x: point.x, y: point.y, w: 0, h: 0 });

	const pins = comments.flatMap((comment) => {
		if (comment.status === "resolved" && comment.id !== openId) return [];
		const point = commentCanvasPoint(comment, frameBoxes);
		return point ? [{ comment, position: screenPoint(point) }] : [];
	});
	const openPin = pins.find((pin) => pin.comment.id === openId);
	const openPosition = openPin ? popoverPosition(openPin.position, canvasSize) : null;
	const draft = thread && thread.pageName === pageName && !("id" in thread) ? thread : null;
	const draftBox = draft?.frame ? frameBoxes.get(draft.frame) : undefined;
	const draftCanvasPoint = draft && draftBox ? { x: draftBox.x + draft.x, y: draftBox.y + draft.y } : draft;
	const draftPosition = draftCanvasPoint ? screenPoint(draftCanvasPoint) : null;
	const newComment = draft && draftPosition ? { draft, pin: draftPosition, popover: popoverPosition(draftPosition, canvasSize) } : null;
	const togglePin = (commentId: string) => {
		const opened = commentId === openId ? null : { pageName, id: commentId };
		store.set(commentThreadAtom, opened);
	};

	return (
		<>
			{pins.map(({ comment, position }) => (
				<CommentPin key={comment.id} comment={comment} position={position} isOpen={comment.id === openId} onClick={() => togglePin(comment.id)} />
			))}
			{newComment && (
				<NewCommentPopover draft={newComment.draft} pin={newComment.pin} position={newComment.popover} />
			)}
			{openPin && openPosition && <CommentThreadPopover pageName={pageName} comment={openPin.comment} position={openPosition} />}
		</>
	);
}

export function NewCommentPopover({ draft, pin, position }: NewCommentPopoverProps) {
	return (
		<>
			<span className="comment-pin draft" style={{ left: pin.x, top: pin.y }} />
			<CommentPopover key={`${draft.x},${draft.y}`} position={position} label="New comment">
				<CommentComposer placeholder="Add a comment…" submit="Post" onPost={(text) => postComment(draft, text)} />
			</CommentPopover>
		</>
	);
}

/** The comments of every page, current page first. */
export function CommentsPanel() {
	const commentTexts = useAtomValue(commentTextsAtom);
	const currentPageName = useAtomValue(pageNameAtom);
	const thread = useAtomValue(commentThreadAtom);
	const allPages = useAtomValue(pagesAtom);
	const frameIdsByPageName = useMemo(() => {
		const entries = allPages.map((page): [string, Set<string>] => {
			const frameIds = page.frames.map((frame) => frame.id);
			return [page.name, new Set(frameIds)];
		});
		return new Map(entries);
	}, [allPages]);
	const [showResolved, setShowResolved] = useState(false);
	const pageComments = useMemo(
		() =>
			Object.keys(commentTexts)
				.sort((first, second) => (first === currentPageName ? -1 : second === currentPageName ? 1 : first.localeCompare(second)))
				.map((pageName) => {
					const { comments } = readComments(commentTexts[pageName]);
					return { pageName, comments };
				}),
		[commentTexts, currentPageName],
	);
	const allComments = pageComments.flatMap(({ comments }) => comments);
	const resolvedCount = countComments(allComments, "resolved");
	const shownPages = pageComments
		.map(({ pageName, comments }) => ({ pageName, comments: comments.filter((comment) => showResolved || comment.status === "open") }))
		.filter(({ comments }) => comments.length > 0);
	const isActive = (pageName: string, commentId: string) => thread !== null && "id" in thread && thread.pageName === pageName && thread.id === commentId;
	const isFrameMissing = (pageName: string, comment: Comment) => {
		const frameIds = frameIdsByPageName.get(pageName) ?? new Set<string>();
		return isFrameGone(comment, frameIds);
	};
	const hasNoComments = shownPages.length === 0;
	return (
		<div className="panel-scroll comments-panel">
			<div className="comments-tools">
				<Checkbox checked={showResolved} onChange={setShowResolved}>
					Show resolved · {resolvedCount}
				</Checkbox>
			</div>
			{hasNoComments && (
				<div className="panel-empty">
					<p>No open comments.</p>
					<p className="muted">Press C and click the canvas to add one. Run `open-design comments &lt;folder&gt;` to list them in a terminal.</p>
				</div>
			)}
			{shownPages.map(({ pageName, comments }) => (
				<div key={pageName} className="comments-page">
					<div className="comments-page-name">{pageName}</div>
					{comments.map((comment) => (
						<CommentRow key={comment.id} pageName={pageName} comment={comment} isActive={isActive(pageName, comment.id)} isFrameMissing={isFrameMissing(pageName, comment)} />
					))}
				</div>
			))}
		</div>
	);
}

export function useOpenCommentCount(): number {
	const commentTexts = useAtomValue(commentTextsAtom);
	return useMemo(() => {
		const allComments = Object.values(commentTexts).flatMap((text) => readComments(text).comments);
		return countComments(allComments, "open");
	}, [commentTexts]);
}

export function CommentPin({ comment, position, isOpen, onClick }: CommentPinProps) {
	const className = `comment-pin${isOpen ? " open" : ""}${comment.status === "resolved" ? " resolved" : ""}`;
	const initial = authorInitial(comment.by);
	return (
		<button
			type="button"
			className={className}
			style={{ left: position.x, top: position.y }}
			title={`${comment.by}: ${comment.text}`}
			aria-label={`Comment by ${comment.by}`}
			onPointerDown={(event) => event.stopPropagation()}
			onClick={onClick}
		>
			{initial}
		</button>
	);
}

function CommentPopover({ position, children, label }: CommentPopoverProps) {
	return (
		<div className="comment-popover" role="dialog" aria-label={label} style={{ left: position.x, top: position.y, width: POPOVER_WIDTH }} onPointerDown={(event) => event.stopPropagation()}>
			{children}
		</div>
	);
}

/** A text box that posts on Enter and closes the thread on Escape. */
function CommentComposer({ placeholder, submit, onPost }: CommentComposerProps) {
	const [text, setText] = useState("");
	const isBlank = !text.trim();
	const send = () => {
		if (isBlank) return;
		onPost(text);
		setText("");
	};
	return (
		<div className="comment-composer">
			<textarea
				autoFocus
				rows={2}
				value={text}
				placeholder={placeholder}
				aria-label={placeholder}
				onChange={(event) => setText(event.target.value)}
				onKeyDown={(event) => {
					if (event.key === "Enter" && !event.shiftKey) {
						event.preventDefault();
						send();
					}
					if (event.key === "Escape") closeThread();
				}}
			/>
			<button type="button" className="btn primary" disabled={isBlank} onClick={send}>
				{submit}
			</button>
		</div>
	);
}

function CommentMessage({ message }: CommentMessageProps) {
	const initial = authorInitial(message.by);
	return (
		<div className="comment-message">
			<div className="comment-meta">
				<span className="comment-avatar">{initial}</span>
				<strong>{message.by}</strong>
				<span className="muted">{message.at}</span>
			</div>
			<p>{message.text}</p>
		</div>
	);
}

export function CommentThreadPopover({ pageName, comment, position }: CommentThreadPopoverProps) {
	const resolved = comment.status === "resolved";
	const resolveIcon = resolved ? "RotateCcw" : "Check";
	const resolveTitle = resolved ? "Reopen" : "Resolve";
	const toggleResolved = () => {
		const status = resolved ? "open" : "resolved";
		saveEditedComments(pageName, (text) => setCommentStatus(text, comment.id, status));
		if (!resolved) closeThread();
	};
	const deleteComment = () => {
		saveEditedComments(pageName, (text) => deleteThread(text, comment.id));
		closeThread();
	};
	const postReply = (replyText: string) => {
		const by = store.get(commentAuthorAtom);
		const now = new Date();
		const at = formatLocalTime(now);
		saveEditedComments(pageName, (text) => addReply(text, comment.id, { by, at, text: replyText }));
	};
	return (
		<CommentPopover position={position} label={`Comment ${comment.id}`}>
			<div className="comment-head">
				<span className="muted">
					{comment.id}
					{comment.frame ? ` · #${comment.frame}` : ""}
					{comment.question ? ` · ${comment.question}` : ""}
				</span>
				<span className="spacer" />
				<IconButton icon={resolveIcon} title={resolveTitle} onClick={toggleResolved} />
				<IconButton icon="Trash2" title="Delete the thread" onClick={deleteComment} />
				<IconButton icon="X" title="Close (Esc)" onClick={closeThread} />
			</div>
			<div className="comment-messages">
				<CommentMessage message={comment} />
				{comment.replies.map((reply) => (
					<CommentMessage key={reply.path} message={reply} />
				))}
			</div>
			<CommentComposer placeholder="Reply…" submit="Reply" onPost={postReply} />
		</CommentPopover>
	);
}

function CommentRow({ pageName, comment, isActive, isFrameMissing }: CommentRowProps) {
	const isResolved = comment.status === "resolved";
	const className = `comment-row${isActive ? " active" : ""}${isResolved ? " resolved" : ""}`;
	const initial = authorInitial(comment.by);
	const goneNote = isFrameMissing ? " (frame gone)" : "";
	const locationLabel = comment.frame ? `#${comment.frame}${goneNote}${comment.question ? ` · ${comment.question}` : ""}` : "canvas";
	const replyCount = comment.replies.length;
	const replyNote = replyCount > 0 ? ` · ${replyCount} ${replyCount === 1 ? "reply" : "replies"}` : "";
	return (
		<button type="button" className={className} onClick={() => openThread(pageName, comment)}>
			<span className="comment-avatar">{initial}</span>
			<span className="comment-row-body">
				<span className="comment-meta">
					<strong>{comment.by}</strong>
					<span className="muted">{comment.at}</span>
					{isResolved && <Icon name="Check" size={12} />}
				</span>
				<span className="comment-row-text">{comment.text}</span>
				<span className="muted">
					{locationLabel}
					{replyNote}
				</span>
			</span>
		</button>
	);
}

export function usePageComments(pageName: string): Comment[] {
	const text = useAtomValue(commentTextsAtom)[pageName];
	return useMemo(() => readComments(text ?? "").comments, [text]);
}

function countComments(comments: Comment[], status: Comment["status"]): number {
	return comments.filter((comment) => comment.status === status).length;
}

function saveEditedComments(pageName: string, editText: (text: string) => string): void {
	const text = store.get(commentTextsAtom)[pageName] ?? "";
	const editedText = editText(text);
	saveComments(pageName, editedText);
}

/** Null when the frame of the comment is not on the page any more. */
function commentCanvasPoint(comment: Comment, frameBoxes: Map<string, LayoutBox>): Point | null {
	if (!comment.frame) return { x: comment.x, y: comment.y };
	const frameBox = frameBoxes.get(comment.frame);
	return frameBox ? { x: frameBox.x + comment.x, y: frameBox.y + comment.y } : null;
}

function frameBoxesById(pageName: string, boxes: LayoutBox[]): Map<string, LayoutBox> {
	const frames = findPage(pageName)?.frames ?? [];
	const boxEntries = boxes.map((box): [string, LayoutBox] => [box.boxPath, box]);
	const boxesByPath = new Map(boxEntries);
	const boxesById = new Map<string, LayoutBox>();
	for (const frame of frames) {
		const frameBox = boxesByPath.get(frame.path);
		if (frameBox) boxesById.set(frame.id, frameBox);
	}
	return boxesById;
}

export function closeThread(): void {
	store.set(commentThreadAtom, null);
}

function authorInitial(authorName: string): string {
	const firstLetter = authorName.trim()[0] ?? "?";
	return firstLetter.toUpperCase();
}

function postComment(draft: DraftComment, commentText: string): void {
	const { pageName, frame, x, y, question } = draft;
	const text = store.get(commentTextsAtom)[pageName] ?? "";
	const by = store.get(commentAuthorAtom);
	const now = new Date();
	const at = formatLocalTime(now);
	const addedComment = addComment(text, { frame, x, y, question, by, at, text: commentText });
	saveComments(pageName, addedComment.text);
	// In Play mode an open thread would take the next C key into its reply box.
	const isPlaying = store.get(playFrameKeysAtom) !== null;
	store.set(commentThreadAtom, isPlaying ? null : { pageName, id: addedComment.id });
}

/** Right of the pin, or left of it when the canvas has no room on the right. */
export function popoverPosition(pin: Point, canvasSize: Size): Point {
	const rightOfPin = pin.x + 34;
	const leftOfPin = Math.max(8, pin.x - POPOVER_WIDTH - 8);
	const x = rightOfPin + POPOVER_WIDTH > canvasSize.w - 8 ? leftOfPin : rightOfPin;
	const lowestY = Math.min(pin.y - 30, canvasSize.h - POPOVER_MIN_HEIGHT);
	const y = Math.max(8, lowestY);
	return { x, y };
}

/** Also switches to the page of the thread and moves the view to its pin. */
function openThread(pageName: string, comment: Comment): void {
	const page = findPage(pageName);
	const project = store.get(projectAtom);
	const { boxes } = layoutPage(page, project);
	const frameBoxes = frameBoxesById(pageName, boxes);
	const point = commentCanvasPoint(comment, frameBoxes);
	store.set(pageNameAtom, pageName);
	store.set(selectedPathsAtom, []);
	store.set(commentThreadAtom, { pageName, id: comment.id });
	// The pin goes left of the center, so that the thread fits on its right.
	const zoom = store.get(currentViewAtom)?.zoom ?? 1;
	if (point) centerView({ x: point.x + POPOVER_WIDTH / 2 / zoom, y: point.y });
}

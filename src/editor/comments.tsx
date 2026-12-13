/** Comment pins and threads on the canvas, and the Comments tab of the left panel. */
import { getDefaultStore, useAtomValue } from "jotai";
import { useMemo, useState } from "react";
import { type Comment, addComment, addReply, commentTime, deleteComment, readComments, setCommentStatus } from "../core/comments";
import type { Rect } from "./boxes";
import { centerView } from "./actions";
import { type Item, layoutPage } from "./layout";
import { saveComments } from "./page-edits";
import { authorAtom, commentsAtom, pageNameAtom, pagesAtom, projectAtom, selectedAtom, viewAtom } from "./project.atoms";
import { commentThreadAtom } from "./ui.atoms";
import { Icon, IconButton } from "./ui";

type Point = { x: number; y: number };

// The MessageCircle icon of the toolbar. The click point is the tip of its tail.
const CURSOR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="white" stroke="#1e1e1e" stroke-width="2" stroke-linejoin="round"><path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"/></svg>`;
export const COMMENT_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(CURSOR_SVG)}") 3 21, crosshair`;

function parseComments(source: string | undefined): Comment[] {
	return source ? readComments(source).comments : [];
}

function usePageComments(page: string): Comment[] {
	const source = useAtomValue(commentsAtom)[page];
	return useMemo(() => parseComments(source), [source]);
}

function changeComments(page: string, change: (source: string) => string): void {
	const source = getDefaultStore().get(commentsAtom)[page] ?? "";
	saveComments(page, change(source));
}

/** The canvas point of a comment, or null when its frame is not on the page any more. */
function worldPoint(comment: Comment, frameItems: Map<string, Item>): Point | null {
	if (!comment.frame) return { x: comment.x, y: comment.y };
	const item = frameItems.get(comment.frame);
	return item ? { x: item.x + comment.x, y: item.y + comment.y } : null;
}

/** The frames of the page by frame id, at their canvas position. */
function frameItemsById(page: string, items: Item[]): Map<string, Item> {
	const frames = getDefaultStore().get(pagesAtom).find((candidatePage) => candidatePage.name === page)?.frames ?? [];
	const byRoot = new Map(items.map((item) => [item.root, item]));
	const map = new Map<string, Item>();
	for (const frame of frames) {
		const item = byRoot.get(frame.path);
		if (item) map.set(frame.id, item);
	}
	return map;
}

/** Starts a comment at a canvas point: in the frame under the point, or on the canvas. */
export function startCommentAt(point: Point, items: Item[]): void {
	const store = getDefaultStore();
	const page = store.get(pageNameAtom);
	const frames = frameItemsById(page, items);
	const hit = [...frames].reverse().find(([, item]) => point.x >= item.x && point.x <= item.x + item.w && point.y >= item.y && point.y <= item.y + item.h);
	store.set(commentThreadAtom, hit ? { page, frame: hit[0], x: point.x - hit[1].x, y: point.y - hit[1].y } : { page, frame: null, x: point.x, y: point.y });
}

function closeThread(): void {
	getDefaultStore().set(commentThreadAtom, null);
}

function initial(name: string): string {
	return (name.trim()[0] ?? "?").toUpperCase();
}

/** The pins of the page and the open thread. Drawn over the canvas in screen space. */
export function CommentLayer({ items, toScreen, size }: { items: Item[]; toScreen: (rect: Rect) => Rect; size: { w: number; h: number } }) {
	const page = useAtomValue(pageNameAtom);
	const thread = useAtomValue(commentThreadAtom);
	const comments = usePageComments(page);
	const frameItems = frameItemsById(page, items);
	const openId = thread && thread.page === page && "id" in thread ? thread.id : null;
	const screen = (point: Point) => toScreen({ x: point.x, y: point.y, w: 0, h: 0 });

	const pins = comments.flatMap((comment) => {
		if (comment.status === "resolved" && comment.id !== openId) return [];
		const point = worldPoint(comment, frameItems);
		return point ? [{ comment, at: screen(point) }] : [];
	});
	const open = pins.find((pin) => pin.comment.id === openId);
	const draft = thread && thread.page === page && !("id" in thread) ? thread : null;
	const draftItem = draft?.frame ? frameItems.get(draft.frame) : undefined;
	const draftAt = draft ? screen(draftItem ? { x: draftItem.x + draft.x, y: draftItem.y + draft.y } : draft) : null;

	return (
		<>
			{pins.map(({ comment, at }) => (
				<button
					key={comment.id}
					type="button"
					className={`comment-pin${comment.id === openId ? " open" : ""}${comment.status === "resolved" ? " resolved" : ""}`}
					style={{ left: at.x, top: at.y }}
					title={`${comment.by}: ${comment.text}`}
					aria-label={`Comment by ${comment.by}`}
					onPointerDown={(event) => event.stopPropagation()}
					onClick={() => getDefaultStore().set(commentThreadAtom, comment.id === openId ? null : { page, id: comment.id })}
				>
					{initial(comment.by)}
				</button>
			))}
			{draft && draftAt && (
				<>
					<span className="comment-pin draft" style={{ left: draftAt.x, top: draftAt.y }} />
					<NewComment key={`${draft.x},${draft.y}`} at={popoverPosition(draftAt, size)} onPost={(text) => post(page, draft, text)} />
				</>
			)}
			{open && <Thread page={page} comment={open.comment} at={popoverPosition(open.at, size)} />}
		</>
	);
}

function post(page: string, at: { frame: string | null; x: number; y: number }, text: string): void {
	const store = getDefaultStore();
	const source = store.get(commentsAtom)[page] ?? "";
	const added = addComment(source, { frame: at.frame, x: at.x, y: at.y, by: store.get(authorAtom), at: commentTime(new Date()), text });
	saveComments(page, added.source);
	store.set(commentThreadAtom, { page, id: added.id });
}

const POPOVER_WIDTH = 280;
const POPOVER_MIN_HEIGHT = 240;

/** Right of the pin, or left of it when the canvas has no room on the right; always inside the canvas. */
function popoverPosition(pin: Rect, canvas: { w: number; h: number }): Point {
	const right = pin.x + 34;
	const x = right + POPOVER_WIDTH > canvas.w - 8 ? Math.max(8, pin.x - POPOVER_WIDTH - 8) : right;
	const y = Math.max(8, Math.min(pin.y - 30, canvas.h - POPOVER_MIN_HEIGHT));
	return { x, y };
}

function CommentPopover({ at, children, label }: { at: Point; children: React.ReactNode; label: string }) {
	return (
		<div className="comment-popover" role="dialog" aria-label={label} style={{ left: at.x, top: at.y, width: POPOVER_WIDTH }} onPointerDown={(event) => event.stopPropagation()}>
			{children}
		</div>
	);
}

/** A text box that posts on Enter and closes the thread on Escape. */
function Composer({ placeholder, submit, onPost }: { placeholder: string; submit: string; onPost: (text: string) => void }) {
	const [text, setText] = useState("");
	const send = () => {
		if (!text.trim()) return;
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
			<button type="button" className="btn primary" disabled={!text.trim()} onClick={send}>
				{submit}
			</button>
		</div>
	);
}

function NewComment({ at, onPost }: { at: Point; onPost: (text: string) => void }) {
	return (
		<CommentPopover at={at} label="New comment">
			<Composer placeholder="Add a comment…" submit="Post" onPost={onPost} />
		</CommentPopover>
	);
}

function Message({ by, at, text }: { by: string; at: string; text: string }) {
	return (
		<div className="comment-message">
			<div className="comment-meta">
				<span className="comment-avatar">{initial(by)}</span>
				<strong>{by}</strong>
				<span className="muted">{at}</span>
			</div>
			<p>{text}</p>
		</div>
	);
}

function Thread({ page, comment, at }: { page: string; comment: Comment; at: Point }) {
	const resolved = comment.status === "resolved";
	return (
		<CommentPopover at={at} label={`Comment ${comment.id}`}>
			<div className="comment-head">
				<span className="muted">
					{comment.id}
					{comment.frame ? ` · #${comment.frame}` : ""}
				</span>
				<span className="spacer" />
				<IconButton
					icon={resolved ? "RotateCcw" : "Check"}
					title={resolved ? "Reopen" : "Resolve"}
					onClick={() => {
						changeComments(page, (source) => setCommentStatus(source, comment.id, resolved ? "open" : "resolved"));
						if (!resolved) closeThread();
					}}
				/>
				<IconButton
					icon="Trash2"
					title="Delete the thread"
					onClick={() => {
						changeComments(page, (source) => deleteComment(source, comment.id));
						closeThread();
					}}
				/>
				<IconButton icon="X" title="Close (Esc)" onClick={closeThread} />
			</div>
			<div className="comment-messages">
				<Message by={comment.by} at={comment.at} text={comment.text} />
				{comment.replies.map((reply) => (
					<Message key={reply.path} by={reply.by} at={reply.at} text={reply.text} />
				))}
			</div>
			<Composer
				placeholder="Reply…"
				submit="Reply"
				onPost={(text) => changeComments(page, (source) => addReply(source, comment.id, { by: getDefaultStore().get(authorAtom), at: commentTime(new Date()), text }))}
			/>
		</CommentPopover>
	);
}

/** Opens a thread: shows its page and moves the view to its pin. */
function openThread(page: string, comment: Comment): void {
	const store = getDefaultStore();
	const target = store.get(pagesAtom).find((candidatePage) => candidatePage.name === page);
	const { items } = layoutPage(target, store.get(projectAtom), new Map());
	const point = worldPoint(comment, frameItemsById(page, items));
	store.set(pageNameAtom, page);
	store.set(selectedAtom, []);
	store.set(commentThreadAtom, { page, id: comment.id });
	// The pin goes left of the center, so that the thread fits on its right.
	const zoom = store.get(viewAtom)?.zoom ?? 1;
	if (point) centerView(point.x + POPOVER_WIDTH / 2 / zoom, point.y);
}

/** The comments of every page, open first. */
export function CommentsPanel() {
	const sources = useAtomValue(commentsAtom);
	const current = useAtomValue(pageNameAtom);
	const thread = useAtomValue(commentThreadAtom);
	const allPages = useAtomValue(pagesAtom);
	const frameIds = useMemo(() => new Set(allPages.flatMap((page) => page.frames.map((frame) => `${page.name}#${frame.id}`))), [allPages]);
	const [showResolved, setShowResolved] = useState(false);
	const pages = useMemo(
		() =>
			Object.keys(sources)
				.sort((first, second) => (first === current ? -1 : second === current ? 1 : first.localeCompare(second)))
				.map((page) => ({ page, comments: parseComments(sources[page]) })),
		[sources, current],
	);
	const resolvedCount = pages.reduce((total, pageComments) => total + pageComments.comments.filter((comment) => comment.status === "resolved").length, 0);
	const shown = pages.map((pageComments) => ({ ...pageComments, comments: pageComments.comments.filter((comment) => showResolved || comment.status === "open") })).filter((pageComments) => pageComments.comments.length > 0);
	return (
		<div className="panel-scroll comments-panel">
			<div className="comments-tools">
				<label className="check">
					<input type="checkbox" checked={showResolved} onChange={(event) => setShowResolved(event.target.checked)} />
					Show resolved · {resolvedCount}
				</label>
			</div>
			{shown.length === 0 && (
				<div className="panel-empty">
					<p>No open comments.</p>
					<p className="muted">Press C and click the canvas to add one. Run `open-design comments &lt;folder&gt;` to list them in a terminal.</p>
				</div>
			)}
			{shown.map(({ page, comments }) => (
				<div key={page} className="comments-page">
					<div className="comments-page-name">{page}</div>
					{comments.map((comment) => {
						const active = thread !== null && "id" in thread && thread.page === page && thread.id === comment.id;
						return (
							<button
								key={comment.id}
								type="button"
								className={`comment-row${active ? " active" : ""}${comment.status === "resolved" ? " resolved" : ""}`}
								onClick={() => openThread(page, comment)}
							>
								<span className="comment-avatar">{initial(comment.by)}</span>
								<span className="comment-row-body">
									<span className="comment-meta">
										<strong>{comment.by}</strong>
										<span className="muted">{comment.at}</span>
										{comment.status === "resolved" && <Icon name="Check" size={12} />}
									</span>
									<span className="comment-row-text">{comment.text}</span>
									<span className="muted">
										{comment.frame ? `#${comment.frame}${frameIds.has(`${page}#${comment.frame}`) ? "" : " (frame gone)"}` : "canvas"}
										{comment.replies.length > 0 ? ` · ${comment.replies.length} ${comment.replies.length === 1 ? "reply" : "replies"}` : ""}
									</span>
								</span>
							</button>
						);
					})}
				</div>
			))}
		</div>
	);
}

/** The number of open comments of every page, for the tab label. */
export function useOpenCommentCount(): number {
	const sources = useAtomValue(commentsAtom);
	return useMemo(() => Object.values(sources).reduce((total, source) => total + parseComments(source).filter((comment) => comment.status === "open").length, 0), [sources]);
}

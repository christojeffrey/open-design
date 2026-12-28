/**
 * Comments of a page, in `<page>.comments.jsx` next to the page.
 *
 *   <Comment id="c1" frame="receive-mobile" x={24} y={310} by="jeff" at="2026-12-12 16:42" status="open">Scan the bin first.</Comment>
 *   <Reply to="c1" by="claude" at="2026-12-12 16:50">Moved the bin field up.</Reply>
 *
 * A comment is pinned to a frame id and a point in that frame, because layer paths change on every edit.
 * A comment with no `frame` is pinned to a point of the canvas.
 * `question` is the summary of the `<details>` that was open in Play mode, because its screen shows only then.
 * The text is one paragraph; `&`, `<`, `>`, `{` and `}` are written as HTML entities.
 */
import { applyToEach, insertNode, removeNode, setAttribute, sortForRemoval } from "./edit";
import { type ElementNode, type Path, childIndex, numberAttribute, stringAttribute, childPath, elements, parse, DOCUMENT_ROOT } from "./parse";
import { errorMessage, firstFreeSuffix } from "./utils";

export const COMMENTS_SUFFIX = ".comments.jsx";

const ENTITIES: [string, string][] = [
	["&", "&amp;"],
	["<", "&lt;"],
	[">", "&gt;"],
	["{", "&#123;"],
	["}", "&#125;"],
];

type CommentStatus = "open" | "resolved";
export type Reply = { by: string; at: string; text: string; path: Path };
export type Comment = {
	id: string;
	frame: string | null;
	x: number;
	y: number;
	question: string | null;
	by: string;
	at: string;
	status: CommentStatus;
	text: string;
	replies: Reply[];
	path: Path;
	line: number;
};
export type NewComment = { frame: string | null; x: number; y: number; question?: string | null; by: string; at: string; text: string };

export function commentsFileName(pageName: string): string {
	return `${pageName}${COMMENTS_SUFFIX}`;
}

export function pageNameFromCommentsFile(file: string): string {
	return file.slice(0, -COMMENTS_SUFFIX.length);
}

export function readComments(text: string): { comments: Comment[]; error: null } | { comments: never[]; error: string } {
	let nodes: ElementNode[];
	try {
		const designTree = parse(text);
		nodes = elements(designTree.children);
	} catch (error) {
		return { comments: [], error: errorMessage(error) };
	}
	const comments: Comment[] = [];
	const commentsById = new Map<string, Comment>();
	nodes.forEach((node, index) => {
		const path = childPath(DOCUMENT_ROOT, index);
		if (node.tag === "Comment") {
			const comment: Comment = {
				id: stringAttribute(node, "id") ?? `line-${node.line}`,
				frame: stringAttribute(node, "frame") ?? null,
				x: numberAttribute(node, "x"),
				y: numberAttribute(node, "y"),
				question: stringAttribute(node, "question") ?? null,
				by: stringAttribute(node, "by") ?? "",
				at: stringAttribute(node, "at") ?? "",
				status: stringAttribute(node, "status") === "resolved" ? "resolved" : "open",
				text: commentText(node),
				replies: [],
				path,
				line: node.line,
			};
			comments.push(comment);
			commentsById.set(comment.id, comment);
		} else if (node.tag === "Reply") {
			const parentId = stringAttribute(node, "to") ?? "";
			const parentComment = commentsById.get(parentId);
			const reply: Reply = { by: stringAttribute(node, "by") ?? "", at: stringAttribute(node, "at") ?? "", text: commentText(node), path };
			parentComment?.replies.push(reply);
		}
	});
	return { comments, error: null };
}

export function addComment(text: string, newComment: NewComment): { text: string; id: string } {
	const { comments } = readComments(text);
	const id = nextCommentId(comments);
	const frame = newComment.frame ? ` frame=${quote(newComment.frame)}` : "";
	const question = newComment.question ? ` question=${quote(newComment.question)}` : "";
	const markup = `<Comment id=${quote(id)}${frame} x={${Math.round(newComment.x)}} y={${Math.round(newComment.y)}}${question} by=${quote(newComment.by)} at=${quote(newComment.at)} status="open">${encodeText(newComment.text)}</Comment>`;
	const designTree = parse(text);
	const topLevelCount = elements(designTree.children).length;
	const inserted = insertNode(text, DOCUMENT_ROOT, topLevelCount, markup);
	return { text: inserted.text, id };
}

export function addReply(text: string, commentId: string, reply: Pick<Reply, "by" | "at" | "text">): string {
	const comment = requireComment(text, commentId);
	const lastThreadPath = comment.replies[comment.replies.length - 1]?.path ?? comment.path;
	const index = childIndex(lastThreadPath) + 1;
	const markup = `<Reply to=${quote(commentId)} by=${quote(reply.by)} at=${quote(reply.at)}>${encodeText(reply.text)}</Reply>`;
	return insertNode(text, DOCUMENT_ROOT, index, markup).text;
}

export function setCommentStatus(text: string, id: string, status: CommentStatus): string {
	const comment = requireComment(text, id);
	return setAttribute(text, comment.path, "status", status);
}

export function deleteThread(text: string, id: string): string {
	const comment = requireComment(text, id);
	const replyPaths = comment.replies.map((reply) => reply.path);
	const removalPaths = sortForRemoval([comment.path, ...replyPaths]);
	return applyToEach(text, removalPaths, removeNode);
}

export function formatLocalTime(date: Date): string {
	const year = date.getFullYear();
	const monthNumber = date.getMonth() + 1;
	const month = twoDigits(monthNumber);
	const dayNumber = date.getDate();
	const day = twoDigits(dayNumber);
	const hourNumber = date.getHours();
	const hours = twoDigits(hourNumber);
	const minuteNumber = date.getMinutes();
	const minutes = twoDigits(minuteNumber);
	return `${year}-${month}-${day} ${hours}:${minutes}`;
}

export function isFrameGone(comment: Comment, frameIds: ReadonlySet<string>): boolean {
	return !!comment.frame && !frameIds.has(comment.frame);
}

export function formatComments(pageName: string, comments: Comment[], frameIds: ReadonlySet<string>): string[] {
	const lines: string[] = [];
	for (const comment of comments) {
		const where = comment.frame ? `#${comment.frame}${isFrameGone(comment, frameIds) ? " (frame gone)" : ""}${comment.question ? ` "${comment.question}"` : ""}` : "canvas";
		lines.push(`${pageName}${COMMENTS_SUFFIX}:${comment.line}  ${comment.id}  ${comment.status}  ${where} (${comment.x}, ${comment.y})  ${comment.by}: ${comment.text}`);
		for (const reply of comment.replies) lines.push(`    ${reply.by}: ${reply.text}`);
	}
	return lines;
}

function encodeText(text: string): string {
	let encoded = text.replace(/\s+/g, " ").trim();
	for (const [plain, entity] of ENTITIES) encoded = encoded.split(plain).join(entity);
	return encoded;
}

function decodeText(text: string): string {
	let decoded = text;
	for (const [plain, entity] of [...ENTITIES].reverse()) decoded = decoded.split(entity).join(plain);
	return decoded;
}

function commentText(node: ElementNode): string {
	const encoded = node.children.map((child) => (child.type === "text" ? child.value : "")).join(" ");
	return decodeText(encoded);
}

function quote(value: string): string {
	return `"${value.replace(/"/g, "'")}"`;
}

function nextCommentId(comments: Comment[]): string {
	const ids = comments.map((comment) => comment.id);
	const takenIds = new Set(ids);
	const suffix = firstFreeSuffix(1, (candidate) => takenIds.has(`c${candidate}`));
	return `c${suffix}`;
}

function twoDigits(value: number): string {
	return String(value).padStart(2, "0");
}

function requireComment(text: string, id: string): Comment {
	const comment = readComments(text).comments.find((candidate) => candidate.id === id);
	if (!comment) throw new Error(`no comment ${id}`);
	return comment;
}

/**
 * Comments of a page, in `<page>.comments.jsx` next to the page.
 *
 *   <Comment id="c1" frame="receive-mobile" x={24} y={310} by="jeff" at="2026-12-12 16:42" status="open">Scan the bin first.</Comment>
 *   <Reply to="c1" by="claude" at="2026-12-12 16:50">Moved the bin field up.</Reply>
 *
 * A comment is pinned to a frame id and a point in that frame, because layer paths change on every edit.
 * A comment with no `frame` is pinned to a point of the canvas.
 * The text is one paragraph; `&`, `<`, `>`, `{` and `}` are written as HTML entities.
 */
import { insertNode, removalOrder, removeNode, setAttribute } from "./edit";
import { type ElementNode, type Path, numberAttribute, stringAttribute, childPath, elements, parse } from "./parse";

export const COMMENTS_SUFFIX = ".comments.jsx";

export type CommentStatus = "open" | "resolved";
export type Reply = { by: string; at: string; text: string; path: Path; line: number };
export type Comment = {
	id: string;
	frame: string | null;
	x: number;
	y: number;
	by: string;
	at: string;
	status: CommentStatus;
	text: string;
	replies: Reply[];
	path: Path;
	line: number;
};

const ENTITIES: [string, string][] = [
	["&", "&amp;"],
	["<", "&lt;"],
	[">", "&gt;"],
	["{", "&#123;"],
	["}", "&#125;"],
];

function encodeText(text: string): string {
	let out = text.replace(/\s+/g, " ").trim();
	for (const [plain, entity] of ENTITIES) out = out.split(plain).join(entity);
	return out;
}

function decodeText(text: string): string {
	let out = text;
	for (const [plain, entity] of [...ENTITIES].reverse()) out = out.split(entity).join(plain);
	return out;
}

function commentText(node: ElementNode): string {
	return decodeText(node.children.map((child) => (child.type === "text" ? child.value : "")).join(" "));
}

/** The comments of a comments file, each with its replies, in file order. */
export function readComments(source: string): { comments: Comment[]; error: string | null } {
	let nodes: ElementNode[];
	try {
		nodes = elements(parse(source).children);
	} catch (error) {
		return { comments: [], error: error instanceof Error ? error.message : String(error) };
	}
	const comments: Comment[] = [];
	const byId = new Map<string, Comment>();
	nodes.forEach((node, index) => {
		const path = childPath(null, index);
		if (node.tag === "Comment") {
			const comment: Comment = {
				id: stringAttribute(node, "id") ?? `line-${node.line}`,
				frame: stringAttribute(node, "frame") ?? null,
				x: numberAttribute(node, "x"),
				y: numberAttribute(node, "y"),
				by: stringAttribute(node, "by") ?? "",
				at: stringAttribute(node, "at") ?? "",
				status: stringAttribute(node, "status") === "resolved" ? "resolved" : "open",
				text: commentText(node),
				replies: [],
				path,
				line: node.line,
			};
			comments.push(comment);
			byId.set(comment.id, comment);
		} else if (node.tag === "Reply") {
			const to = byId.get(stringAttribute(node, "to") ?? "");
			to?.replies.push({ by: stringAttribute(node, "by") ?? "", at: stringAttribute(node, "at") ?? "", text: commentText(node), path, line: node.line });
		}
	});
	return { comments, error: null };
}

function quote(value: string): string {
	return `"${value.replace(/"/g, "'")}"`;
}

/** The next free id: c1, c2, … */
function nextCommentId(comments: Comment[]): string {
	let suffix = 1;
	const taken = new Set(comments.map((comment) => comment.id));
	while (taken.has(`c${suffix}`)) suffix++;
	return `c${suffix}`;
}

export type NewComment = { frame: string | null; x: number; y: number; by: string; at: string; text: string };

/** Appends a comment. Returns the new source and the id. */
export function addComment(source: string, comment: NewComment): { source: string; id: string } {
	const { comments } = readComments(source);
	const id = nextCommentId(comments);
	const frame = comment.frame ? ` frame=${quote(comment.frame)}` : "";
	const markup = `<Comment id=${quote(id)}${frame} x={${Math.round(comment.x)}} y={${Math.round(comment.y)}} by=${quote(comment.by)} at=${quote(comment.at)} status="open">${encodeText(comment.text)}</Comment>`;
	const count = elements(parse(source).children).length;
	return { source: insertNode(source, null, count, markup).source, id };
}

/** Adds a reply after the last line of the thread. */
export function addReply(source: string, to: string, reply: { by: string; at: string; text: string }): string {
	const { comments } = readComments(source);
	const comment = comments.find((comment) => comment.id === to);
	if (!comment) throw new Error(`no comment ${to}`);
	const last = comment.replies[comment.replies.length - 1]?.path ?? comment.path;
	const index = Number(last) + 1;
	const markup = `<Reply to=${quote(to)} by=${quote(reply.by)} at=${quote(reply.at)}>${encodeText(reply.text)}</Reply>`;
	return insertNode(source, null, index, markup).source;
}

function mustFind(source: string, id: string): Comment {
	const comment = readComments(source).comments.find((comment) => comment.id === id);
	if (!comment) throw new Error(`no comment ${id}`);
	return comment;
}

export function setCommentStatus(source: string, id: string, status: CommentStatus): string {
	return setAttribute(source, mustFind(source, id).path, "status", status);
}

/** Removes a comment and its replies. */
export function deleteComment(source: string, id: string): string {
	const comment = mustFind(source, id);
	let next = source;
	for (const path of removalOrder([comment.path, ...comment.replies.map((reply) => reply.path)])) next = removeNode(next, path);
	return next;
}

/** A local time as `2026-12-12 16:42`. */
export function commentTime(date: Date): string {
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Comments as plain lines, for the terminal and for agents. */
export function formatComments(page: string, comments: Comment[], frames: Set<string>): string[] {
	const lines: string[] = [];
	for (const comment of comments) {
		const where = comment.frame ? `#${comment.frame}${frames.has(comment.frame) ? "" : " (frame gone)"}` : "canvas";
		lines.push(`${page}${COMMENTS_SUFFIX}:${comment.line}  ${comment.id}  ${comment.status}  ${where} (${comment.x}, ${comment.y})  ${comment.by}: ${comment.text}`);
		for (const reply of comment.replies) lines.push(`    ${reply.by}: ${reply.text}`);
	}
	return lines;
}

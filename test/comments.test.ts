import { describe, expect, test } from "bun:test";
import { addComment, addReply, deleteThread, formatComments, readComments, setCommentStatus } from "../src/core/comments";

const NEW = { frame: "receive-mobile", x: 24.4, y: 310, by: "jeff", at: "2026-12-12 16:42" };

describe("comments file", () => {
	test("a new comment is one line with the next free id", () => {
		const first = addComment("", { ...NEW, text: "Scan the bin first." });
		expect(first.id).toBe("c1");
		expect(first.text).toBe('<Comment id="c1" frame="receive-mobile" x={24} y={310} by="jeff" at="2026-12-12 16:42" status="open">Scan the bin first.</Comment>\n');
		expect(addComment(first.text, { ...NEW, text: "Second" }).id).toBe("c2");
	});

	test("a reply goes after the last line of its thread, not at the end of the file", () => {
		let source = addComment("", { ...NEW, text: "One" }).text;
		source = addComment(source, { ...NEW, text: "Two" }).text;
		source = addReply(source, "c1", { by: "claude", at: "2026-12-12 16:50", text: "Done" });
		source = addReply(source, "c1", { by: "jeff", at: "2026-12-12 16:51", text: "Thanks" });
		const lines = source.trim().split("\n").filter(Boolean);
		expect(lines.map((line) => /^<(\w+)/.exec(line)?.[1])).toEqual(["Comment", "Reply", "Reply", "Comment"]);
		const { comments } = readComments(source);
		expect(comments[0].replies.map((reply) => reply.text)).toEqual(["Done", "Thanks"]);
		expect(comments[1].replies).toEqual([]);
	});

	test("text with markup characters survives a round trip", () => {
		const text = 'Use <Field> & {label}, not "Bin"';
		const { text: source } = addComment("", { ...NEW, text });
		expect(source).toContain("&lt;Field&gt; &amp; &#123;label&#125;");
		expect(readComments(source).comments[0].text).toBe(text);
	});

	test("resolve, then delete removes the thread with its replies", () => {
		let source = addComment("", { ...NEW, text: "One" }).text;
		source = addComment(source, { ...NEW, text: "Two" }).text;
		source = addReply(source, "c1", { by: "claude", at: "x", text: "Done" });
		source = setCommentStatus(source, "c1", "resolved");
		expect(readComments(source).comments[0].status).toBe("resolved");
		const left = readComments(deleteThread(source, "c1")).comments;
		expect(left.map((comment) => comment.id)).toEqual(["c2"]);
		expect(deleteThread(source, "c1")).not.toContain("Reply");
	});

	test("a broken file reports the parse error instead of throwing", () => {
		const result = readComments("<Comment id=");
		expect(result.comments).toEqual([]);
		expect(result.error).toBe('1:13 expected "string" or {number}');
	});

	test("a comment in Play mode keeps the question that was open", () => {
		const { text: source } = addComment("", { ...NEW, question: "What about RFID?", text: "One" });
		const { comments } = readComments(source);
		expect(comments[0].question).toBe("What about RFID?");
		expect(formatComments("transfer", comments, new Set(["receive-mobile"]))[0]).toBe('transfer.comments.jsx:1  c1  open  #receive-mobile "What about RFID?" (24, 310)  jeff: One');
	});

	test("the terminal format marks a comment whose frame is gone", () => {
		const { comments } = readComments(addComment("", { ...NEW, text: "One" }).text);
		expect(formatComments("transfer", comments, new Set())[0]).toBe("transfer.comments.jsx:1  c1  open  #receive-mobile (frame gone) (24, 310)  jeff: One");
	});
});

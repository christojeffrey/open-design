import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findLayoutProblems } from "../src/server/layout";

/** A frame whose two texts are 40px apart at the start, so the first one needs more than 40px to collide. */
const frame = (id: string, first: string, second = '<span class="absolute left-10 top-0">Agus Santoso</span>') => `<Frame id="${id}" x={0} y={0} w={400} h={300}>
	${first}
	${second}
</Frame>
`;

const LONG = "Whole warehouse of 248 bins";

test("reports the text that overlaps or is cut off, and only that text", async () => {
	const folder = mkdtempSync(join(tmpdir(), "open-design-"));
	const row = (cell: string) => `<div class="flex w-80"><div class="${cell}">${LONG}</div><div>Agus Santoso</div></div>`;
	writeFileSync(
		join(folder, "home.design.jsx"),
		[
			frame("overlap", row("w-10 whitespace-nowrap"), ""),
			frame("cut", row("w-10 whitespace-nowrap overflow-hidden"), ""),
			frame("truncated", row("w-10 truncate"), ""),
			frame("scrolled", row("w-10 whitespace-nowrap overflow-x-auto"), ""),
			frame("on-purpose", row("w-10 whitespace-nowrap overflow-hidden text-clip"), ""),
			frame("popover", `<div class="h-4 overflow-hidden"><div class="absolute top-20">${row("w-10 whitespace-nowrap")}</div></div>`, ""),
			frame("dialog", `<span>${LONG}</span>`, '<div class="absolute top-0 left-0"><span>Agus Santoso</span></div>'),
			frame("note-overlap", row("w-10 whitespace-nowrap"), ""),
		].join(""),
	);
	const messages = (await findLayoutProblems(folder, undefined)).map((problem) => problem.message).sort();
	expect(messages).toEqual([`frame "cut": "${LONG}" is cut off`, `frame "overlap": "${LONG}" overlaps "Agus Santoso"`, `frame "popover": "${LONG}" overlaps "Agus Santoso"`]);
}, 30_000);

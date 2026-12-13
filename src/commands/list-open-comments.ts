import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { COMMENTS_SUFFIX, formatComments, pageNameFromCommentsFile, readComments } from "../core/comments";
import { readProject } from "../server/design-folder";

export async function listOpenComments(folderPath: string): Promise<void> {
	const project = readProject(folderPath);
	const allFrameIds = project.pages.flatMap((page) => page.frames.map((frame) => frame.id));
	const frameIds = new Set(allFrameIds);
	let openCount = 0;
	for (const file of readdirSync(folderPath).filter((fileName) => fileName.endsWith(COMMENTS_SUFFIX)).sort()) {
		const pageName = pageNameFromCommentsFile(file);
		const path = join(folderPath, file);
		const text = readFileSync(path, "utf8");
		const { comments, error } = readComments(text);
		if (error) console.log(`${file}: ${error}`);
		const openComments = comments.filter((comment) => comment.status === "open");
		openCount += openComments.length;
		for (const line of formatComments(pageName, openComments, frameIds)) console.log(line);
	}
	console.log(`${openCount} open comments`);
	if (openCount) console.log(`To reply, add <Reply to="c1" by="claude" at="…">text</Reply> after the thread. To resolve, set status="resolved" on the <Comment>.`);
}

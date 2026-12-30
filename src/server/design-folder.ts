import { existsSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, watch, writeFileSync } from "node:fs";
import { join } from "node:path";
import { COMMENTS_SUFFIX, commentsFileName, pageNameFromCommentsFile } from "../core/comments";
import { PAGE_NAME_PATTERN, PAGE_SUFFIX, type Page, type Project, buildProject, pageFileName, pageNameFromFile, parsePage } from "../core/project";
import type { NamedText, ServerMessage } from "../core/protocol";

type DesignFileMessage = Exclude<ServerMessage, { type: "css" }>;

export type DesignFolder = ReturnType<typeof openDesignFolder>;

type DesignFile = { file: string; kind: "page" | "comments"; pageName: string };

export function readProject(folderPath: string): Project {
	const pageFiles = readdirSync(folderPath).filter((file) => file.endsWith(PAGE_SUFFIX));
	const pages = pageFiles.map((file) => {
		const path = join(folderPath, file);
		const text = readFileSync(path, "utf8");
		const pageName = pageNameFromFile(file);
		return parsePage(pageName, text);
	});
	return buildProject(pages);
}

/** `onChange` hears of each change to a page or a comments file after the first read. */
export function openDesignFolder(folderPath: string, onChange: (message: DesignFileMessage) => void) {
	const pages = new Map<string, Page>();
	const commentTexts = new Map<string, string>();
	const lastSeenModifiedTimes = new Map<string, number>();
	const pathOf = (file: string) => join(folderPath, file);
	const fileExists = (file: string) => {
		const path = pathOf(file);
		return existsSync(path);
	};
	const rememberModifiedTime = (file: string) => {
		const path = pathOf(file);
		const { mtimeMs } = statSync(path);
		lastSeenModifiedTimes.set(file, mtimeMs);
	};
	const writeFile = (file: string, text: string) => {
		const path = pathOf(file);
		writeFileSync(path, text);
		rememberModifiedTime(file);
	};
	const deleteFile = (file: string) => {
		const path = pathOf(file);
		unlinkSync(path);
		lastSeenModifiedTimes.delete(file);
	};
	const renameFile = (from: string, to: string) => {
		const fromPath = pathOf(from);
		const toPath = pathOf(to);
		renameSync(fromPath, toPath);
		lastSeenModifiedTimes.delete(from);
		rememberModifiedTime(to);
	};
	const readIfChanged = (file: string): string | null => {
		const path = pathOf(file);
		try {
			const modifiedTime = statSync(path).mtimeMs;
			if (lastSeenModifiedTimes.get(file) === modifiedTime) return null;
			const text = readFileSync(path, "utf8");
			lastSeenModifiedTimes.set(file, modifiedTime);
			return text;
		} catch {
			// A file that cannot be read must not stop the server, which has the other folders too.
			return null;
		}
	};
	const listDesignFiles = () =>
		readdirSync(folderPath).flatMap((file): DesignFile[] => {
			if (file.endsWith(PAGE_SUFFIX)) return [{ file, kind: "page", pageName: pageNameFromFile(file) }];
			if (file.endsWith(COMMENTS_SUFFIX)) return [{ file, kind: "comments", pageName: pageNameFromCommentsFile(file) }];
			return [];
		});

	for (const { file, kind, pageName } of listDesignFiles()) {
		const text = readIfChanged(file);
		if (text === null) continue;
		if (kind === "page") {
			const page = parsePage(pageName, text);
			pages.set(pageName, page);
		} else {
			commentTexts.set(pageName, text);
		}
	}

	const buildCurrentProject = () => {
		const currentPages = [...pages.values()];
		return buildProject(currentPages);
	};
	let currentProject = buildCurrentProject();

	const updatePageText = (pageName: string, text: string) => {
		if (pages.get(pageName)?.text === text) return;
		const page = parsePage(pageName, text);
		pages.set(pageName, page);
		currentProject = buildCurrentProject();
		onChange({ type: "page", name: pageName, text });
	};
	const removePage = (pageName: string) => {
		if (!pages.delete(pageName)) return;
		currentProject = buildCurrentProject();
		onChange({ type: "remove", name: pageName });
	};
	const updateCommentsText = (pageName: string, text: string) => {
		if (commentTexts.get(pageName) === text) return;
		commentTexts.set(pageName, text);
		onChange({ type: "comments", name: pageName, text });
	};
	const removeComments = (pageName: string) => {
		if (!commentTexts.delete(pageName)) return;
		onChange({ type: "comments", name: pageName, text: null });
	};

	const removeUnseen = (knownPageNames: Iterable<string>, seenPageNames: Set<string>, fileNameForPage: (pageName: string) => string, removeByPageName: (pageName: string) => void) => {
		for (const pageName of [...knownPageNames]) {
			if (seenPageNames.has(pageName)) continue;
			const file = fileNameForPage(pageName);
			lastSeenModifiedTimes.delete(file);
			removeByPageName(pageName);
		}
	};
	/** Reads every file whose modification time changed. fs.watch on macOS misses renames (sed -i), so this also runs on a timer. */
	const rescan = () => {
		const seenPageNames = new Set<string>();
		const seenCommentPageNames = new Set<string>();
		for (const { file, kind, pageName } of listDesignFiles()) {
			const seenNames = kind === "page" ? seenPageNames : seenCommentPageNames;
			seenNames.add(pageName);
			const text = readIfChanged(file);
			if (text === null) continue;
			if (kind === "page") updatePageText(pageName, text);
			else updateCommentsText(pageName, text);
		}
		const knownPageNames = pages.keys();
		removeUnseen(knownPageNames, seenPageNames, pageFileName, removePage);
		const knownCommentPageNames = commentTexts.keys();
		removeUnseen(knownCommentPageNames, seenCommentPageNames, commentsFileName, removeComments);
	};

	return {
		path: folderPath,
		project: () => currentProject,
		pageTexts: (): NamedText[] => [...pages.values()].map((page) => ({ name: page.name, text: page.text })),
		commentTexts: (): NamedText[] => [...commentTexts].map(([name, text]) => ({ name, text })),
		savePage(pageName: string, text: string): void {
			const file = pageFileName(pageName);
			writeFile(file, text);
			updatePageText(pageName, text);
		},
		/** Blank text removes the comments file. */
		saveComments(pageName: string, text: string): void {
			const file = commentsFileName(pageName);
			if (text.trim() !== "") {
				writeFile(file, text);
				updateCommentsText(pageName, text);
				return;
			}
			if (fileExists(file)) deleteFile(file);
			else lastSeenModifiedTimes.delete(file);
			removeComments(pageName);
		},
		renamePage(pageName: string, newPageName: string): "renamed" | "bad name" | "name taken" {
			const text = pages.get(pageName)?.text;
			if (!PAGE_NAME_PATTERN.test(newPageName) || text === undefined) return "bad name";
			const newFile = pageFileName(newPageName);
			if (pages.has(newPageName) || fileExists(newFile)) return "name taken";
			const file = pageFileName(pageName);
			renameFile(file, newFile);
			removePage(pageName);
			updatePageText(newPageName, text);
			const comments = commentTexts.get(pageName);
			const commentsFile = commentsFileName(pageName);
			if (comments !== undefined && fileExists(commentsFile)) {
				const newCommentsFile = commentsFileName(newPageName);
				renameFile(commentsFile, newCommentsFile);
				removeComments(pageName);
				updateCommentsText(newPageName, comments);
			}
			return "renamed";
		},
		/** False when there is no such page. */
		deletePage(pageName: string): boolean {
			if (!pages.has(pageName)) return false;
			const file = pageFileName(pageName);
			deleteFile(file);
			removePage(pageName);
			const commentsFile = commentsFileName(pageName);
			if (fileExists(commentsFile)) {
				deleteFile(commentsFile);
				removeComments(pageName);
			}
			return true;
		},
		/** Returns the function that stops watching. `onFolderRemoved` hears that the folder itself is gone. */
		startWatching(onFolderRemoved: () => void): () => void {
			let debounceTimer: Timer | undefined;
			const rescanFolder = () => {
				if (existsSync(folderPath)) rescan();
				else onFolderRemoved();
			};
			const watcher = watch(folderPath, () => {
				clearTimeout(debounceTimer);
				debounceTimer = setTimeout(rescanFolder, 30);
			});
			const pollTimer = setInterval(rescanFolder, 500);
			return () => {
				watcher.close();
				clearTimeout(debounceTimer);
				clearInterval(pollTimer);
			};
		},
	};
}

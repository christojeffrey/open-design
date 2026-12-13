/** The page and comments files: loading, edits with undo history, saves, and outside changes. */
import { getDefaultStore } from "jotai";
import { type Path, nodeAt } from "../core/parse";
import { type Page, isLibraryPage, loadPage, sortPages } from "../core/project";
import { authorAtom, commentsAtom, cssErrorAtom, cssVersionAtom, pageNameAtom, pagesAtom, folderPathAtom, saveStateAtom, selectedPathsAtom, findPage } from "./project.atoms";
import { toast, toastFailure } from "./ui.atoms";
import { readHash } from "./url-hash";

const UNDO_LIMIT = 300;
const undoStacks = new Map<string, string[]>();
const redoStacks = new Map<string, string[]>();
/** The page texts that the editor saved and the server did not send back yet, by page name. */
const savesAwaitingEcho = new Map<string, string[]>();
let saveChain: Promise<unknown> = Promise.resolve();

/** The page to show when no page is asked for: the first feature page, else the first page. */
function defaultPageName(pages: Page[]): string {
	return pages.find((page) => !isLibraryPage(page.name))?.name ?? pages[0]?.name ?? "";
}

function setPageText(name: string, text: string): Page {
	const store = getDefaultStore();
	const pages = store.get(pagesAtom);
	const previous = pages.find((page) => page.name === name);
	const page = loadPage(name, text, previous);
	const otherPages = pages.filter((otherPage) => otherPage.name !== name);
	store.set(pagesAtom, sortPages([...otherPages, page]));
	return page;
}

function dropMissingSelection(page: Page): void {
	const { designTree } = page;
	if (!designTree) return;
	getDefaultStore().set(selectedPathsAtom, (selected) => selected.filter((path) => nodeAt(designTree, path)));
}

export function loadProject(data: {
	root: string;
	cssError: string | null;
	cssVersion: number;
	author: string;
	pages: { name: string; text: string }[];
	comments: { name: string; text: string }[];
}): void {
	const store = getDefaultStore();
	undoStacks.clear();
	redoStacks.clear();
	savesAwaitingEcho.clear();
	const pages = sortPages(data.pages.map((pageFile) => loadPage(pageFile.name, pageFile.text)));
	const hash = readHash();
	const pageName = pages.find((candidatePage) => candidatePage.name === hash.page)?.name ?? defaultPageName(pages);
	store.set(folderPathAtom, data.root);
	store.set(cssErrorAtom, data.cssError);
	store.set(cssVersionAtom, data.cssVersion);
	store.set(authorAtom, data.author);
	store.set(commentsAtom, Object.fromEntries(data.comments.map((commentsFile) => [commentsFile.name, commentsFile.text])));
	store.set(pagesAtom, pages);
	store.set(pageNameAtom, pageName);
	store.set(selectedPathsAtom, hash.page === pageName && hash.selection ? [hash.selection] : []);
}

function removePage(name: string): void {
	const store = getDefaultStore();
	undoStacks.delete(name);
	redoStacks.delete(name);
	savesAwaitingEcho.delete(name);
	const pages = store.get(pagesAtom).filter((page) => page.name !== name);
	store.set(pagesAtom, pages);
	if (store.get(pageNameAtom) !== name) return;
	store.set(pageNameAtom, defaultPageName(pages));
	store.set(selectedPathsAtom, []);
}

/** A change made outside the editor: bash, another editor, git. */
export function externalPageChange(name: string, text: string | null): void {
	if (text === null) return removePage(name);
	const store = getDefaultStore();
	const awaitedTexts = savesAwaitingEcho.get(name);
	const echoIndex = awaitedTexts?.indexOf(text) ?? -1;
	// The server sends each save back. An echo of an earlier save must not revert the edits made after it.
	if (awaitedTexts && echoIndex >= 0) {
		awaitedTexts.splice(0, echoIndex + 1);
		return;
	}
	const previous = findPage(name);
	if (previous?.text === text) return;
	savesAwaitingEcho.delete(name);
	// The outside change is one undo step, so that undo does not remove it together with the edit before it.
	if (previous && !previous.error) recordUndoStep(name, previous.text);
	const page = setPageText(name, text);
	if (store.get(pageNameAtom) === name) dropMissingSelection(page);
}

/** Saves one file after the saves before it, and shows the result in the save status. */
function saveFile(url: string, text: string): Promise<unknown> {
	const store = getDefaultStore();
	store.set(saveStateAtom, { status: "saving", message: "" });
	saveChain = saveChain
		.then(() => fetch(url, { method: "PUT", body: text }))
		.then((response) => {
			if (!response.ok) throw new Error(`save failed: ${response.status}`);
			store.set(saveStateAtom, { status: "saved", message: "" });
		})
		.catch((error: Error) => {
			store.set(saveStateAtom, { status: "error", message: error.message });
			toast(error.message, "error");
		});
	return saveChain;
}

function savePage(name: string, text: string): Promise<unknown> {
	savesAwaitingEcho.set(name, [...(savesAwaitingEcho.get(name) ?? []), text]);
	return saveFile(`/api/page/${name}`, text);
}

/** A change of a comments file made outside the editor. */
export function setCommentsSource(name: string, text: string | null): void {
	getDefaultStore().set(commentsAtom, (comments) => {
		const { [name]: _, ...others } = comments;
		return text === null ? others : { ...others, [name]: text };
	});
}

/** Comments have no undo: each change is saved at once, like a sent message. */
export function saveComments(name: string, text: string): Promise<unknown> {
	setCommentsSource(name, text.trim() ? text : null);
	return saveFile(`/api/comments/${name}`, text);
}

type EditResult = string | { source: string; path?: Path | null; paths?: Path[] };

/** Applies a text edit to a page, saves it, and records it for undo. Without a page name, the page on screen. */
export function edit(change: (text: string) => EditResult, pageName?: string, { joinLastUndoStep = false } = {}): boolean {
	const store = getDefaultStore();
	const currentPageName = store.get(pageNameAtom);
	const name = pageName ?? currentPageName;
	const page = findPage(name);
	if (!page) return false;
	if (page.error && name === currentPageName) {
		toast(`Fix line ${page.error.line} of ${name}.design.jsx first: ${page.error.message}`, "error");
		return false;
	}
	let result: EditResult;
	try {
		result = change(page.text);
	} catch (error) {
		toastFailure(error);
		return false;
	}
	const source = typeof result === "string" ? result : result.source;
	if (source === page.text) return false;
	if (!joinLastUndoStep || !undoStacks.get(name)?.length) recordUndoStep(name, page.text);
	setPageText(name, source);
	if (typeof result !== "string" && name === currentPageName) {
		if (result.paths) store.set(selectedPathsAtom, result.paths);
		else if (result.path !== undefined) store.set(selectedPathsAtom, result.path ? [result.path] : []);
	}
	savePage(name, source);
	return true;
}

function recordUndoStep(pageName: string, text: string): void {
	const undoStack = undoStacks.get(pageName) ?? [];
	undoStack.push(text);
	if (undoStack.length > UNDO_LIMIT) undoStack.shift();
	undoStacks.set(pageName, undoStack);
	redoStacks.set(pageName, []);
}

export function undo(): void {
	restoreFrom(undoStacks, redoStacks, "Nothing to undo");
}

export function redo(): void {
	restoreFrom(redoStacks, undoStacks, "Nothing to redo");
}

/** Restores the last text of `from` on the current page, and pushes the current text on `to`. */
function restoreFrom(from: Map<string, string[]>, to: Map<string, string[]>, nothingMessage: string): void {
	const store = getDefaultStore();
	const pageName = store.get(pageNameAtom);
	const page = findPage(pageName);
	const text = from.get(pageName)?.pop();
	if (text === undefined || !page) return toast(nothingMessage);
	to.set(pageName, [...(to.get(pageName) ?? []), page.text]);
	const restored = setPageText(pageName, text);
	dropMissingSelection(restored);
	savePage(pageName, text);
}

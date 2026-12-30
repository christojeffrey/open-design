import { getDefaultStore } from "jotai";
import { type Path, nodeAt } from "../core/parse";
import { type Page, isLibraryPage, pageFileName, parsePage, sortPages } from "../core/project";
import type { ProjectResponse } from "../core/protocol";
import { commentAuthorAtom, commentTextsAtom, cssErrorAtom, cssVersionAtom, pageNameAtom, pagesAtom, folderPathAtom, saveStateAtom, selectedPathsAtom, findPage } from "./project.atoms";
import { toast, toastFailure } from "./ui.atoms";
import { readHash } from "./url-hash";

type LoadedProject = Pick<ProjectResponse, "root" | "cssError" | "cssVersion" | "author" | "pages" | "comments">;

type EditResult = string | { text: string; path?: Path | null; paths?: never } | { text: string; paths: Path[]; path?: never };

const UNDO_LIMIT = 300;
const store = getDefaultStore();
const undoStacks = new Map<string, string[]>();
const redoStacks = new Map<string, string[]>();
const savesAwaitingEcho = new Map<string, string[]>();
/** The error message of each file whose newest text is not on disk, by the URL that saves it. */
const failedSaves = new Map<string, string>();
let saveChain: Promise<unknown> = Promise.resolve();

export function loadProject(projectResponse: LoadedProject): void {
	undoStacks.clear();
	redoStacks.clear();
	savesAwaitingEcho.clear();
	failedSaves.clear();
	const parsedPages = projectResponse.pages.map((pageFile) => parsePage(pageFile.name, pageFile.text));
	const pages = sortPages(parsedPages);
	const hash = readHash();
	const pageName = pages.find((candidatePage) => candidatePage.name === hash.pageName)?.name ?? defaultPageName(pages);
	const commentTextEntries = projectResponse.comments.map((commentsFile): [string, string] => [commentsFile.name, commentsFile.text]);
	const commentTexts = Object.fromEntries(commentTextEntries);
	const selectedPaths = hash.pageName === pageName && hash.path ? [hash.path] : [];
	store.set(folderPathAtom, projectResponse.root);
	store.set(cssErrorAtom, projectResponse.cssError);
	store.set(cssVersionAtom, projectResponse.cssVersion);
	store.set(commentAuthorAtom, projectResponse.author);
	store.set(commentTextsAtom, commentTexts);
	store.set(pagesAtom, pages);
	store.set(pageNameAtom, pageName);
	store.set(selectedPathsAtom, selectedPaths);
}

export function receivePageText(pageName: string, text: string): void {
	const awaitedTexts = savesAwaitingEcho.get(pageName);
	const echoIndex = awaitedTexts?.indexOf(text) ?? -1;
	// The server sends each save back. An echo of an earlier save must not revert the edits made after it.
	if (awaitedTexts && echoIndex >= 0) {
		awaitedTexts.splice(0, echoIndex + 1);
		return;
	}
	const previousPage = findPage(pageName);
	if (previousPage?.text === text) return;
	savesAwaitingEcho.delete(pageName);
	forgetFailedSave(pageSaveUrl(pageName));
	// The outside change is one undo step, so that undo does not remove it together with the edit before it.
	if (previousPage && !previousPage.error) recordUndoStep(pageName, previousPage.text);
	const page = setPageText(pageName, text);
	if (store.get(pageNameAtom) === pageName) dropMissingSelection(page);
}

export function removePage(pageName: string): void {
	undoStacks.delete(pageName);
	redoStacks.delete(pageName);
	savesAwaitingEcho.delete(pageName);
	forgetFailedSave(pageSaveUrl(pageName));
	forgetFailedSave(commentsSaveUrl(pageName));
	const pages = store.get(pagesAtom).filter((page) => page.name !== pageName);
	store.set(pagesAtom, pages);
	if (store.get(pageNameAtom) !== pageName) return;
	const shownPageName = defaultPageName(pages);
	store.set(pageNameAtom, shownPageName);
	store.set(selectedPathsAtom, []);
}

export function setCommentsText(pageName: string, text: string | null): void {
	store.set(commentTextsAtom, (commentTexts) => {
		const { [pageName]: _, ...otherTexts } = commentTexts;
		return text === null ? otherTexts : { ...otherTexts, [pageName]: text };
	});
}

/** Comments have no undo: each change is saved at once, like a sent message. */
export function saveComments(pageName: string, text: string): Promise<unknown> {
	// The server deletes a comments file that is saved blank.
	const storedText = text.trim() ? text : null;
	setCommentsText(pageName, storedText);
	return queueSave(commentsSaveUrl(pageName), text);
}

/** Saves the text that the user is typing, which is saved on blur, and waits for all earlier saves. False when a file is still not saved. */
export async function saveOpenEdits(): Promise<boolean> {
	if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
	await saveChain;
	return failedSaves.size === 0;
}

/** Applies a text edit to a page, saves it, and records it for undo. Without a page name, the page on screen. */
export function edit(change: (text: string) => EditResult, pageName?: string, { joinLastUndoStep = false } = {}): boolean {
	const currentPageName = store.get(pageNameAtom);
	const editedPageName = pageName ?? currentPageName;
	const page = findPage(editedPageName);
	if (!page) return false;
	if (page.error && editedPageName === currentPageName) {
		const fileName = pageFileName(editedPageName);
		toast(`Fix line ${page.error.line} of ${fileName} first: ${page.error.message}`, "error");
		return false;
	}
	let result: EditResult;
	try {
		result = change(page.text);
	} catch (error) {
		toastFailure(error);
		return false;
	}
	const nextText = typeof result === "string" ? result : result.text;
	if (nextText === page.text) return false;
	if (!joinLastUndoStep || !undoStacks.get(editedPageName)?.length) recordUndoStep(editedPageName, page.text);
	setPageText(editedPageName, nextText);
	if (typeof result !== "string" && editedPageName === currentPageName) {
		if (result.paths) store.set(selectedPathsAtom, result.paths);
		else if (result.path !== undefined) {
			const selectedPaths = result.path ? [result.path] : [];
			store.set(selectedPathsAtom, selectedPaths);
		}
	}
	savePage(editedPageName, nextText);
	return true;
}

export function undo(): void {
	restoreFrom(undoStacks, redoStacks, "Nothing to undo");
}

export function redo(): void {
	restoreFrom(redoStacks, undoStacks, "Nothing to redo");
}

function defaultPageName(pages: Page[]): string {
	return pages.find((page) => !isLibraryPage(page.name))?.name ?? pages[0]?.name ?? "";
}

function setPageText(pageName: string, text: string): Page {
	const pages = store.get(pagesAtom);
	const previousPage = findPage(pageName);
	const page = parsePage(pageName, text, previousPage);
	const otherPages = pages.filter((otherPage) => otherPage.name !== pageName);
	const sortedPages = sortPages([...otherPages, page]);
	store.set(pagesAtom, sortedPages);
	return page;
}

function dropMissingSelection(page: Page): void {
	const { designTree } = page;
	if (!designTree) return;
	store.set(selectedPathsAtom, (selectedPaths) => selectedPaths.filter((path) => nodeAt(designTree, path)));
}

function pageSaveUrl(pageName: string): string {
	return `api/page/${pageName}`;
}

function commentsSaveUrl(pageName: string): string {
	return `api/comments/${pageName}`;
}

function forgetFailedSave(url: string): void {
	if (failedSaves.delete(url)) showSaveResult();
}

function showSaveResult(): void {
	const [message] = failedSaves.values();
	store.set(saveStateAtom, message === undefined ? { status: "saved" } : { status: "error", message });
}

/** Also shows the result in the save status. */
function queueSave(url: string, text: string): Promise<unknown> {
	store.set(saveStateAtom, { status: "saving" });
	saveChain = saveChain
		.then(() => fetch(url, { method: "PUT", body: text }))
		.then((response) => {
			if (!response.ok) throw new Error(`save failed: ${response.status}`);
			failedSaves.delete(url);
			showSaveResult();
		})
		.catch((error: Error) => {
			failedSaves.set(url, error.message);
			showSaveResult();
			toastFailure(error);
		});
	return saveChain;
}

function savePage(pageName: string, text: string): Promise<unknown> {
	const awaitedTexts = savesAwaitingEcho.get(pageName) ?? [];
	savesAwaitingEcho.set(pageName, [...awaitedTexts, text]);
	return queueSave(pageSaveUrl(pageName), text);
}

function recordUndoStep(pageName: string, text: string): void {
	const undoStack = undoStacks.get(pageName) ?? [];
	undoStack.push(text);
	if (undoStack.length > UNDO_LIMIT) undoStack.shift();
	undoStacks.set(pageName, undoStack);
	redoStacks.set(pageName, []);
}

function restoreFrom(fromStacks: Map<string, string[]>, toStacks: Map<string, string[]>, nothingMessage: string): void {
	const pageName = store.get(pageNameAtom);
	const page = findPage(pageName);
	const text = fromStacks.get(pageName)?.pop();
	if (text === undefined || !page) return toast(nothingMessage);
	const toStack = toStacks.get(pageName) ?? [];
	toStacks.set(pageName, [...toStack, page.text]);
	const restoredPage = setPageText(pageName, text);
	dropMissingSelection(restoredPage);
	savePage(pageName, text);
}

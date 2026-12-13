/** Editor state. The file text is the truth: each canvas edit is a text edit, saved at once. */
import { useSyncExternalStore } from "react";
import { type Path, nodeAt } from "../core/parse";
import { type Page, type Project, buildProject, isLibraryPage, loadPage, sortPages } from "../core/project";

export type View = { x: number; y: number; zoom: number };
type SaveStatus = "saved" | "saving" | "error";
export type Tool = "move" | "hand" | "frame" | "section" | "rect" | "text" | "comment";

export type Prefs = {
	showLeft: boolean;
	showRight: boolean;
	leftWidth: number;
	rightWidth: number;
	leftTab: "file" | "assets" | "comments";
	rightTab: "design" | "prototype" | "code";
	rulers: boolean;
	dotGrid: boolean;
	pixelGrid: boolean;
	layoutGrids: boolean;
	snap: boolean;
	pagesOpen: boolean;
};

export const DEFAULT_PREFS: Prefs = {
	showLeft: true,
	showRight: true,
	leftWidth: 260,
	rightWidth: 280,
	leftTab: "file",
	rightTab: "design",
	rulers: true,
	dotGrid: false,
	pixelGrid: true,
	layoutGrids: true,
	snap: true,
	pagesOpen: true,
};

export type MenuItem = { label: string; shortcut?: string; run?: () => void; danger?: boolean; disabled?: boolean; checked?: boolean; items?: MenuItem[] } | "separator";

export type Modal =
	| { kind: "prompt"; title: string; label: string; value: string; placeholder?: string; submit: string; onSubmit: (value: string) => string | null | undefined }
	| { kind: "confirm"; title: string; message: string; submit: string; danger?: boolean; onSubmit: () => void };

export type State = {
	root: string;
	css: string | null;
	cssError: string | null;
	cssVersion: number;
	pages: Page[];
	project: Project;
	page: string;
	/** Every selected node. The last one is the primary selection, which the inspector shows. */
	selected: Path[];
	hover: Path | null;
	views: Record<string, View>;
	play: { stack: string[] } | null;
	status: SaveStatus;
	statusMessage: string;
	layoutVersion: number;
	showProblems: boolean;
	tool: Tool;
	prefs: Prefs;
	modal: Modal | null;
	menu: { x: number; y: number; items: MenuItem[] } | null;
	palette: boolean;
	shortcuts: boolean;
	toast: { text: string; tone: "info" | "error"; id: number } | null;
	/** Text inline editing on the canvas, started by a tool or a double-click. */
	editingText: Path | null;
	/** The source of each `<page>.comments.jsx`, by page name. */
	comments: Record<string, string>;
	/** The name written as `by` on a new comment: the user that runs the server. */
	author: string;
	/** The comment thread open on the canvas, or the point of a comment that is not written yet. */
	commentThread: { page: string; id: string } | { page: string; frame: string | null; x: number; y: number } | null;
};

type Listener = () => void;

function loadPrefs(): Prefs {
	try {
		return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem("open-design-prefs") ?? "{}") };
	} catch {
		return DEFAULT_PREFS;
	}
}

let state: State = {
	root: "",
	css: null,
	cssError: null,
	cssVersion: 0,
	pages: [],
	project: buildProject([]),
	page: "",
	selected: [],
	hover: null,
	views: {},
	play: null,
	status: "saved",
	statusMessage: "",
	layoutVersion: 0,
	showProblems: false,
	tool: "move",
	prefs: typeof localStorage === "undefined" ? DEFAULT_PREFS : loadPrefs(),
	modal: null,
	menu: null,
	palette: false,
	shortcuts: false,
	toast: null,
	editingText: null,
	comments: {},
	author: "",
	commentThread: null,
};
const listeners = new Set<Listener>();
const undoStacks = new Map<string, string[]>();
const redoStacks = new Map<string, string[]>();

export function getState(): State {
	return state;
}

export function setState(patch: Partial<State>): void {
	const previous = state;
	state = { ...state, ...patch };
	const moved = state.page !== previous.page || primarySelection() !== primarySelection(previous);
	if (moved && typeof history !== "undefined") writeHash(state.page, primarySelection());
	for (const listener of listeners) listener();
}

export function setPrefs(patch: Partial<Prefs>): void {
	const prefs = { ...state.prefs, ...patch };
	localStorage.setItem("open-design-prefs", JSON.stringify(prefs));
	setState({ prefs });
}

export function useStore<T>(select: (state: State) => T): T {
	return useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		() => select(state),
	);
}

let toastId = 0;
export function toast(text: string, tone: "info" | "error" = "info"): void {
	const id = ++toastId;
	setState({ toast: { text, tone, id } });
	setTimeout(() => {
		if (state.toast?.id === id) setState({ toast: null });
	}, tone === "error" ? 6000 : 2500);
}

export function currentPage(storeState: State = state): Page | undefined {
	return storeState.pages.find((candidatePage) => candidatePage.name === storeState.page);
}

export function primarySelection(storeState: State = state): Path | null {
	return storeState.selected[storeState.selected.length - 1] ?? null;
}

export function selectedNode(storeState: State = state) {
	const page = currentPage(storeState);
	const path = primarySelection(storeState);
	return page?.designTree && path ? nodeAt(page.designTree, path) : undefined;
}

/** The pages and project with the new text of one page, and that page. */
function withPage(name: string, text: string): { pages: Page[]; project: Project; page: Page } {
	const previous = state.pages.find((page) => page.name === name);
	const page = loadPage(name, text, previous);
	const pages = sortPages([...state.pages.filter((page) => page.name !== name), page]);
	return { pages, project: buildProject(pages), page };
}

/** The page to show when no page is asked for: the first feature page, else the first page. */
function defaultPage(pages: Page[]): string {
	return pages.find((page) => !isLibraryPage(page.name))?.name ?? pages[0]?.name ?? "";
}

export function loadProject(data: {
	root: string;
	css: string | null;
	cssError: string | null;
	cssVersion: number;
	author: string;
	pages: { name: string; text: string }[];
	comments: { name: string; text: string }[];
}): void {
	undoStacks.clear();
	redoStacks.clear();
	unechoed.clear();
	const pages = sortPages(data.pages.map((pageFile) => loadPage(pageFile.name, pageFile.text)));
	const hash = readHash();
	const page = pages.find((candidatePage) => candidatePage.name === hash.page)?.name ?? defaultPage(pages);
	setState({
		root: data.root,
		css: data.css,
		cssError: data.cssError,
		cssVersion: data.cssVersion,
		author: data.author,
		comments: Object.fromEntries(data.comments.map((commentsFile) => [commentsFile.name, commentsFile.text])),
		pages,
		project: buildProject(pages),
		page,
		selected: hash.page === page && hash.selection ? [hash.selection] : [],
	});
}

/** A change made outside the editor: bash, another editor, git. */
export function externalPageChange(name: string, text: string | null): void {
	if (text === null) {
		undoStacks.delete(name);
		redoStacks.delete(name);
		const pages = state.pages.filter((page) => page.name !== name);
		const page = state.page === name ? defaultPage(pages) : state.page;
		setState({ pages, project: buildProject(pages), page, selected: state.page === name ? [] : state.selected });
		return;
	}
	if (state.pages.find((page) => page.name === name)?.text === text) return;
	const sent = unechoed.get(name);
	const echoed = sent?.indexOf(text) ?? -1;
	// The server sends each save back. An echo of an earlier save must not revert the edits made after it.
	if (sent && echoed >= 0) {
		sent.splice(0, echoed + 1);
		return;
	}
	unechoed.delete(name);
	const previous = state.pages.find((page) => page.name === name);
	// The outside change is one undo step, so that undo does not remove it together with the edit before it.
	if (previous && !previous.error) recordUndoStep(name, previous.text);
	const { pages, project, page } = withPage(name, text);
	const designTree = page.designTree;
	if (state.page !== name || !designTree) return setState({ pages, project });
	const selected = state.selected.filter((path) => nodeAt(designTree, path));
	setState({ pages, project, selected });
}

let saveChain: Promise<unknown> = Promise.resolve();

/** Saves one file after the saves before it, and shows the result in the save status. */
function saveFile(url: string, text: string): Promise<unknown> {
	setState({ status: "saving" });
	saveChain = saveChain
		.then(() => fetch(url, { method: "PUT", body: text }))
		.then((response) => {
			if (!response.ok) throw new Error(`save failed: ${response.status}`);
			setState({ status: "saved", statusMessage: "" });
		})
		.catch((error: Error) => {
			setState({ status: "error", statusMessage: error.message });
			toast(error.message, "error");
		});
	return saveChain;
}

/** The page texts that the editor saved and the server did not send back yet, by page name. */
const unechoed = new Map<string, string[]>();

function savePage(name: string, text: string): Promise<unknown> {
	unechoed.set(name, [...(unechoed.get(name) ?? []), text]);
	return saveFile(`/api/page/${name}`, text);
}

/** A change of a comments file made outside the editor. */
export function externalCommentsChange(name: string, text: string | null): void {
	const { [name]: _, ...rest } = state.comments;
	setState({ comments: text === null ? rest : { ...rest, [name]: text } });
}

/** Comments have no undo: each change is saved at once, like a sent message. */
export function saveComments(name: string, text: string): Promise<unknown> {
	externalCommentsChange(name, text.trim() ? text : null);
	return saveFile(`/api/comments/${name}`, text);
}

type EditResult = string | { source: string; path?: Path | null; paths?: Path[] };

/** Applies a text edit to a page, saves it, and records it for undo. */
export function edit(change: (text: string) => EditResult, pageName = state.page, { joinLastUndoStep = false } = {}): boolean {
	const page = state.pages.find((page) => page.name === pageName);
	if (!page) return false;
	if (page.error && pageName === state.page) {
		toast(`Fix line ${page.error.line} of ${pageName}.design.jsx first: ${page.error.message}`, "error");
		return false;
	}
	let result: EditResult;
	try {
		result = change(page.text);
	} catch (error) {
		toast(error instanceof Error ? error.message : String(error), "error");
		return false;
	}
	const source = typeof result === "string" ? result : result.source;
	if (source === page.text) return false;
	if (!joinLastUndoStep || !undoStacks.get(pageName)?.length) recordUndoStep(pageName, page.text);
	const { pages, project } = withPage(pageName, source);
	const patch: Partial<State> = { pages, project, statusMessage: "" };
	if (typeof result !== "string" && pageName === state.page) {
		if (result.paths) patch.selected = result.paths;
		else if (result.path !== undefined) patch.selected = result.path ? [result.path] : [];
	}
	setState(patch);
	savePage(pageName, source);
	return true;
}

function recordUndoStep(pageName: string, text: string): void {
	const undoStack = undoStacks.get(pageName) ?? [];
	undoStack.push(text);
	if (undoStack.length > 300) undoStack.shift();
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
	const fromStack = from.get(state.page) ?? [];
	const toStack = to.get(state.page) ?? [];
	const text = fromStack.pop();
	const page = currentPage();
	if (text === undefined || !page) return toast(nothingMessage);
	toStack.push(page.text);
	to.set(state.page, toStack);
	const { pages, project, page: restored } = withPage(state.page, text);
	const designTree = restored.designTree;
	const selected = designTree ? state.selected.filter((path) => nodeAt(designTree, path)) : [];
	setState({ pages, project, selected });
	savePage(state.page, text);
}

export function select(path: Path | null, page = state.page): void {
	setState({ selected: path ? [path] : [], page, menu: null });
}

/** Shift-click: adds or removes a node from the selection. */
export function toggleSelect(path: Path): void {
	const has = state.selected.includes(path);
	const selected = has ? state.selected.filter((selectedPath) => selectedPath !== path) : [...state.selected, path];
	setState({ selected });
}

/** Makes a selected node the primary selection and keeps the others selected. */
export function makePrimary(path: Path): void {
	const others = state.selected.filter((selectedPath) => selectedPath !== path);
	setState({ selected: [...others, path] });
}

export function selectMany(paths: Path[]): void {
	setState({ selected: paths });
}

let layoutFrame = 0;

/** Asks the overlays to measure the frames again, at most once per animation frame: each loading iframe asks for it. */
export function bumpLayout(): void {
	if (layoutFrame) return;
	layoutFrame = requestAnimationFrame(() => {
		layoutFrame = 0;
		setState({ layoutVersion: state.layoutVersion + 1 });
	});
}

export function followHash(): void {
	const { page, selection } = readHash();
	if (!page || !state.pages.some((candidatePage) => candidatePage.name === page)) return;
	if (page === state.page && selection === primarySelection()) return;
	setState({ page, selected: selection ? [selection] : [] });
}

function readHash(): { page: string | null; selection: Path | null } {
	const params = new URLSearchParams(location.hash.slice(1));
	return { page: params.get("page"), selection: params.get("node") };
}

function writeHash(page: string, path: Path | null): void {
	const params = new URLSearchParams({ page });
	if (path) params.set("node", path);
	history.replaceState(null, "", `#${params}`);
}

export function prompt(options: Omit<Extract<Modal, { kind: "prompt" }>, "kind">): void {
	setState({ modal: { kind: "prompt", ...options } });
}

export function confirm(options: Omit<Extract<Modal, { kind: "confirm" }>, "kind">): void {
	setState({ modal: { kind: "confirm", ...options } });
}

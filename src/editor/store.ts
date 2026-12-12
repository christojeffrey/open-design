/** Editor state. The file text is the truth: each canvas edit is a text edit, saved at once. */
import { useSyncExternalStore } from "react";
import { type Path, nodeAt } from "../core/parse";
import { type Page, type Project, buildProject, loadPage, sortPages } from "../core/project";

export type View = { x: number; y: number; zoom: number };
export type SaveStatus = "saved" | "saving" | "error";
export type Tool = "move" | "hand" | "frame" | "section" | "rect" | "text" | "comment";

export type Prefs = {
	showLeft: boolean;
	showRight: boolean;
	showSource: boolean;
	leftWidth: number;
	rightWidth: number;
	sourceHeight: number;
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
	showSource: true,
	leftWidth: 260,
	rightWidth: 280,
	sourceHeight: 190,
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
	/** The primary selection: the inspector shows it. */
	selection: Path | null;
	/** Every selected node, primary included. */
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
		return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem("jd-prefs") ?? "{}") };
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
	selection: null,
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
	if ("selection" in patch && !("selected" in patch)) patch.selected = patch.selection ? [patch.selection] : [];
	const moved = ("selection" in patch && patch.selection !== state.selection) || ("page" in patch && patch.page !== state.page);
	state = { ...state, ...patch };
	if (moved && typeof history !== "undefined") writeHash(state.page, state.selection);
	for (const listener of listeners) listener();
}

export function setPrefs(patch: Partial<Prefs>): void {
	const prefs = { ...state.prefs, ...patch };
	localStorage.setItem("jd-prefs", JSON.stringify(prefs));
	setState({ prefs });
}

export function useStore<T>(select: (s: State) => T): T {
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

export function currentPage(s: State = state): Page | undefined {
	return s.pages.find((p) => p.name === s.page);
}

export function selectedNode(s: State = state) {
	const page = currentPage(s);
	return page?.doc && s.selection ? nodeAt(page.doc, s.selection) : undefined;
}

function withPage(name: string, text: string): Partial<State> {
	const previous = state.pages.find((p) => p.name === name);
	const page = loadPage(name, text, previous);
	const pages = sortPages([...state.pages.filter((p) => p.name !== name), page]);
	return { pages, project: buildProject(pages) };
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
	const pages = sortPages(data.pages.map((p) => loadPage(p.name, p.text)));
	const hash = readHash();
	const page =
		pages.find((p) => p.name === hash.page)?.name ??
		pages.find((p) => p.name !== "components" && p.name !== "system")?.name ??
		pages[0]?.name ??
		"";
	setState({
		root: data.root,
		css: data.css,
		cssError: data.cssError,
		cssVersion: data.cssVersion,
		author: data.author,
		comments: Object.fromEntries(data.comments.map((c) => [c.name, c.text])),
		pages,
		project: buildProject(pages),
		page,
		selection: hash.page === page ? hash.selection : null,
	});
}

/** A change made outside the editor: bash, another editor, git. */
export function externalPageChange(name: string, text: string | null): void {
	if (text === null) {
		const pages = state.pages.filter((p) => p.name !== name);
		const page = state.page === name ? (pages.find((p) => p.name !== "system" && p.name !== "components")?.name ?? pages[0]?.name ?? "") : state.page;
		setState({ pages, project: buildProject(pages), page, selection: state.page === name ? null : state.selection });
		return;
	}
	if (state.pages.find((p) => p.name === name)?.text === text) return;
	const patch = withPage(name, text);
	const page = patch.pages!.find((p) => p.name === name);
	if (state.page !== name || !page?.doc) return setState(patch);
	const selected = state.selected.filter((p) => nodeAt(page.doc!, p));
	const selection = state.selection && selected.includes(state.selection) ? state.selection : (selected[selected.length - 1] ?? null);
	setState({ ...patch, selection, selected });
}

let saveChain: Promise<unknown> = Promise.resolve();

function put(url: string, text: string): Promise<unknown> {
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

export function save(name: string, text: string): Promise<unknown> {
	return put(`/api/page/${name}`, text);
}

/** A change of a comments file made outside the editor. */
export function externalCommentsChange(name: string, text: string | null): void {
	const { [name]: _, ...rest } = state.comments;
	setState({ comments: text === null ? rest : { ...rest, [name]: text } });
}

/** Comments have no undo: each change is saved at once, like a sent message. */
export function saveComments(name: string, text: string): Promise<unknown> {
	externalCommentsChange(name, text.trim() ? text : null);
	return put(`/api/comments/${name}`, text);
}

export type EditResult = string | { source: string; path?: Path | null; paths?: Path[] };

/**
 * Applies a text edit to a page, saves it, and records it for undo.
 * With `merge`, the edit joins the last undo step, so that one undo reverts both.
 */
export function edit(fn: (text: string) => EditResult, pageName = state.page, merge = false): boolean {
	const page = state.pages.find((p) => p.name === pageName);
	if (!page) return false;
	if (page.error && pageName === state.page) {
		toast(`Fix line ${page.error.line} of ${pageName}.design.jsx first: ${page.error.message}`, "error");
		return false;
	}
	let result: EditResult;
	try {
		result = fn(page.text);
	} catch (error) {
		toast(error instanceof Error ? error.message : String(error), "error");
		return false;
	}
	const source = typeof result === "string" ? result : result.source;
	if (source === page.text) return false;
	const undo = undoStacks.get(pageName) ?? [];
	if (!merge || undo.length === 0) undo.push(page.text);
	if (undo.length > 300) undo.shift();
	undoStacks.set(pageName, undo);
	redoStacks.set(pageName, []);
	const patch: Partial<State> = { ...withPage(pageName, source), statusMessage: "" };
	if (typeof result !== "string" && pageName === state.page) {
		if (result.paths) {
			patch.selected = result.paths;
			patch.selection = result.paths[result.paths.length - 1] ?? null;
		} else if (result.path !== undefined) {
			patch.selection = result.path;
		}
	}
	setState(patch);
	save(pageName, source);
	return true;
}

export function undo(redo = false): void {
	const from = (redo ? redoStacks : undoStacks).get(state.page) ?? [];
	const to = (redo ? undoStacks : redoStacks).get(state.page) ?? [];
	const text = from.pop();
	const page = currentPage();
	if (text === undefined || !page) return toast(redo ? "Nothing to redo" : "Nothing to undo");
	to.push(page.text);
	(redo ? undoStacks : redoStacks).set(state.page, to);
	const patch = withPage(state.page, text);
	const next = patch.pages!.find((p) => p.name === state.page);
	const selected = next?.doc ? state.selected.filter((p) => nodeAt(next.doc!, p)) : [];
	setState({ ...patch, selected, selection: state.selection && selected.includes(state.selection) ? state.selection : (selected[0] ?? null) });
	save(state.page, text);
}

export function select(path: Path | null, page = state.page): void {
	setState({ selection: path, page, menu: null });
}

/** Shift-click: adds or removes a node from the selection. */
export function toggleSelect(path: Path): void {
	const has = state.selected.includes(path);
	const selected = has ? state.selected.filter((p) => p !== path) : [...state.selected, path];
	setState({ selected, selection: selected[selected.length - 1] ?? null });
}

export function selectMany(paths: Path[]): void {
	setState({ selected: paths, selection: paths[paths.length - 1] ?? null });
}

export function bumpLayout(): void {
	setState({ layoutVersion: state.layoutVersion + 1 });
}

export function followHash(): void {
	const { page, selection } = readHash();
	if (!page || !state.pages.some((p) => p.name === page)) return;
	if (page === state.page && selection === state.selection) return;
	setState({ page, selection });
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

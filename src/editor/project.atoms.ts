/** The open design folder: its pages, the page on screen, the selection and the view of each page. */
import { atom, getDefaultStore } from "jotai";
import type { Path } from "../core/parse";
import { type Page, buildProject } from "../core/project";
import { menuAtom } from "./ui.atoms";

export type View = { x: number; y: number; zoom: number };

export const folderPathAtom = atom("");
/** The pages in the order of `sortPages`. The file text of a page is the truth: each canvas edit is a text edit, saved at once. */
export const pagesAtom = atom<Page[]>([]);
export const projectAtom = atom((get) => buildProject(get(pagesAtom)));
export const pageNameAtom = atom("");
export function findPage(name: string): Page | undefined {
	return getDefaultStore().get(pagesAtom).find((page) => page.name === name);
}
export const currentPageAtom = atom((get) => get(pagesAtom).find((page) => page.name === get(pageNameAtom)));
/** Every selected node. The last one is the primary selection, which the inspector shows. */
export const selectedPathsAtom = atom<Path[]>([]);
export const primarySelectionAtom = atom((get) => get(selectedPathsAtom).at(-1) ?? null);

export const viewsAtom = atom<Record<string, View>>({});
/** The view of the page on screen. */
export const viewAtom = atom(
	(get): View | undefined => get(viewsAtom)[get(pageNameAtom)],
	(get, set, view: View) => set(viewsAtom, { ...get(viewsAtom), [get(pageNameAtom)]: view }),
);

export const cssVersionAtom = atom(0);
export const cssErrorAtom = atom<string | null>(null);
export const saveStateAtom = atom<{ status: "saved" | "saving" | "error"; message: string }>({ status: "saved", message: "" });
/** The source of each `<page>.comments.jsx`, by page name. */
export const commentsAtom = atom<Record<string, string>>({});
/** The name written as `by` on a new comment: the user that runs the server. */
export const authorAtom = atom("");

export function select(path: Path | null, pageName?: string): void {
	const store = getDefaultStore();
	if (pageName !== undefined) store.set(pageNameAtom, pageName);
	store.set(selectedPathsAtom, path ? [path] : []);
	store.set(menuAtom, null);
}

/** Shift-click: adds or removes a node from the selection. */
export function toggleSelect(path: Path): void {
	const store = getDefaultStore();
	const selected = store.get(selectedPathsAtom);
	store.set(selectedPathsAtom, selected.includes(path) ? selected.filter((selectedPath) => selectedPath !== path) : [...selected, path]);
}

/** Makes a selected node the primary selection and keeps the others selected. */
export function makePrimary(path: Path): void {
	const store = getDefaultStore();
	const others = store.get(selectedPathsAtom).filter((selectedPath) => selectedPath !== path);
	store.set(selectedPathsAtom, [...others, path]);
}

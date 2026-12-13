/** The open design folder: its pages, the page on screen, the selection and the view of each page. */
import { atom, getDefaultStore } from "jotai";
import { type Path, nodeAt } from "../core/parse";
import { type Page, buildProject } from "../core/project";
import { menuAtom } from "./ui.atoms";

export type View = { x: number; y: number; zoom: number };

export const rootAtom = atom("");
/** The pages in the order of `sortPages`. The file text of a page is the truth: each canvas edit is a text edit, saved at once. */
export const pagesAtom = atom<Page[]>([]);
export const projectAtom = atom((get) => buildProject(get(pagesAtom)));
export const pageNameAtom = atom("");
export const currentPageAtom = atom((get) => get(pagesAtom).find((page) => page.name === get(pageNameAtom)));
/** Every selected node. The last one is the primary selection, which the inspector shows. */
export const selectedAtom = atom<Path[]>([]);
export const primarySelectionAtom = atom((get) => get(selectedAtom).at(-1) ?? null);
export const selectedNodeAtom = atom((get) => {
	const designTree = get(currentPageAtom)?.designTree;
	const path = get(primarySelectionAtom);
	return designTree && path ? nodeAt(designTree, path) : undefined;
});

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
	store.set(selectedAtom, path ? [path] : []);
	store.set(menuAtom, null);
}

/** Shift-click: adds or removes a node from the selection. */
export function toggleSelect(path: Path): void {
	const store = getDefaultStore();
	const selected = store.get(selectedAtom);
	store.set(selectedAtom, selected.includes(path) ? selected.filter((selectedPath) => selectedPath !== path) : [...selected, path]);
}

/** Makes a selected node the primary selection and keeps the others selected. */
export function makePrimary(path: Path): void {
	const store = getDefaultStore();
	const others = store.get(selectedAtom).filter((selectedPath) => selectedPath !== path);
	store.set(selectedAtom, [...others, path]);
}

import { atom, getDefaultStore } from "jotai";
import type { Path } from "../core/parse";
import { type Page, buildProject } from "../core/project";
import { menuAtom } from "./ui.atoms";

export type View = { x: number; y: number; zoom: number };

type SaveState = { status: "saved" | "saving" } | { status: "error"; message: string };

export const folderPathAtom = atom("");
/** The file text of a page is the truth: each canvas edit is a text edit. */
export const pagesAtom = atom<Page[]>([]);
export const projectAtom = atom((get) => {
	const pages = get(pagesAtom);
	return buildProject(pages);
});
export const pageNameAtom = atom("");
export function findPage(pageName: string): Page | undefined {
	return getDefaultStore().get(pagesAtom).find((page) => page.name === pageName);
}
export const currentPageAtom = atom((get) => get(pagesAtom).find((page) => page.name === get(pageNameAtom)));
export const selectedPathsAtom = atom<Path[]>([]);
export const primarySelectionAtom = atom((get) => get(selectedPathsAtom).at(-1) ?? null);

export const viewsAtom = atom<Record<string, View>>({});
export const currentViewAtom = atom(
	(get): View | undefined => get(viewsAtom)[get(pageNameAtom)],
	(get, set, view: View) => {
		const views = get(viewsAtom);
		const pageName = get(pageNameAtom);
		set(viewsAtom, { ...views, [pageName]: view });
	},
);

export const cssVersionAtom = atom(0);
export const cssErrorAtom = atom<string | null>(null);
export const saveStateAtom = atom<SaveState>({ status: "saved" });
export const commentTextsAtom = atom<Record<string, string>>({});
export const commentAuthorAtom = atom("");

export function select(path: Path | null, pageName?: string): void {
	const store = getDefaultStore();
	if (pageName !== undefined) store.set(pageNameAtom, pageName);
	const selectedPaths = path ? [path] : [];
	store.set(selectedPathsAtom, selectedPaths);
	store.set(menuAtom, null);
}

export function showPage(pageName: string): void {
	select(null, pageName);
}

export function toggleSelectedPath(path: Path): void {
	const store = getDefaultStore();
	const selectedPaths = store.get(selectedPathsAtom);
	const toggledPaths = selectedPaths.includes(path) ? selectedPaths.filter((selectedPath) => selectedPath !== path) : [...selectedPaths, path];
	store.set(selectedPathsAtom, toggledPaths);
}

/** Makes a selected node the primary selection and keeps the others selected. */
export function makePrimary(path: Path): void {
	const store = getDefaultStore();
	const otherPaths = store.get(selectedPathsAtom).filter((selectedPath) => selectedPath !== path);
	store.set(selectedPathsAtom, [...otherPaths, path]);
}

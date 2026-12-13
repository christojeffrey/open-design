/** The URL hash names the page and the primary selection, so a reload or a shared link shows the same layer. */
import { getDefaultStore } from "jotai";
import type { Path } from "../core/parse";
import { pageNameAtom, pagesAtom, primarySelectionAtom, selectedPathsAtom } from "./project.atoms";

export function readHash(): { page: string | null; selection: Path | null } {
	// The tests run without a browser, which has no location.
	if (typeof location === "undefined") return { page: null, selection: null };
	const params = new URLSearchParams(location.hash.slice(1));
	return { page: params.get("page"), selection: params.get("node") };
}

function writeHash(): void {
	const store = getDefaultStore();
	const params = new URLSearchParams({ page: store.get(pageNameAtom) });
	const selection = store.get(primarySelectionAtom);
	if (selection) params.set("node", selection);
	history.replaceState(null, "", `#${params}`);
}

export function writeHashOnPageOrSelectionChange(): void {
	const store = getDefaultStore();
	store.sub(pageNameAtom, writeHash);
	store.sub(primarySelectionAtom, writeHash);
}

export function followHash(): void {
	const store = getDefaultStore();
	const { page, selection } = readHash();
	if (!page || !store.get(pagesAtom).some((candidatePage) => candidatePage.name === page)) return;
	if (page === store.get(pageNameAtom) && selection === store.get(primarySelectionAtom)) return;
	store.set(pageNameAtom, page);
	store.set(selectedPathsAtom, selection ? [selection] : []);
}

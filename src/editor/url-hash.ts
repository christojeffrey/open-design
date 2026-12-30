import { getDefaultStore } from "jotai";
import type { Path } from "../core/parse";
import { EDITOR_HASH_MESSAGE } from "../core/protocol";
import { findPage, pageNameAtom, primarySelectionAtom, selectedPathsAtom } from "./project.atoms";

export function readHash(): { pageName: string | null; path: Path | null } {
	// The tests run without a browser, which has no location.
	if (typeof location === "undefined") return { pageName: null, path: null };
	const hashText = location.hash.slice(1);
	const params = new URLSearchParams(hashText);
	return { pageName: params.get("page"), path: params.get("node") };
}

/** The URL hash names the page and the primary selection, so a reload or a shared link shows the same layer. */
export function followSelectionInHash(): void {
	const store = getDefaultStore();
	store.sub(pageNameAtom, writeHash);
	store.sub(primarySelectionAtom, writeHash);
}

export function followHash(): void {
	const store = getDefaultStore();
	const { pageName, path } = readHash();
	if (!pageName || !findPage(pageName)) return;
	if (pageName === store.get(pageNameAtom) && path === store.get(primarySelectionAtom)) return;
	store.set(pageNameAtom, pageName);
	const selectedPaths = path ? [path] : [];
	store.set(selectedPathsAtom, selectedPaths);
}

function writeHash(): void {
	const store = getDefaultStore();
	const pageName = store.get(pageNameAtom);
	const params = new URLSearchParams({ page: pageName });
	const path = store.get(primarySelectionAtom);
	if (path) params.set("node", path);
	history.replaceState(null, "", `#${params}`);
	// The tab bar around the editor copies the hash into the address bar.
	window.parent.postMessage(EDITOR_HASH_MESSAGE, location.origin);
}

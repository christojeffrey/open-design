/** The choices of the user that stay in the browser across runs. */
import { atom, getDefaultStore } from "jotai";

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

const STORAGE_KEY = "open-design-prefs";

function storedPrefs(): Prefs {
	// The tests run without a browser, which has no localStorage.
	if (typeof localStorage === "undefined") return DEFAULT_PREFS;
	try {
		return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") };
	} catch {
		return DEFAULT_PREFS;
	}
}

export const prefsAtom = atom(storedPrefs());

export function setPrefs(patch: Partial<Prefs>): void {
	const store = getDefaultStore();
	const prefs = { ...store.get(prefsAtom), ...patch };
	localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
	store.set(prefsAtom, prefs);
}

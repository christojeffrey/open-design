import { atom, getDefaultStore } from "jotai";

export const RIGHT_TABS = ["design", "prototype", "code"] as const;

export type Preferences = {
	showLeft: boolean;
	showRight: boolean;
	leftWidth: number;
	rightWidth: number;
	leftTab: "file" | "assets" | "comments";
	rightTab: (typeof RIGHT_TABS)[number];
	rulers: boolean;
	dotGrid: boolean;
	pixelGrid: boolean;
	layoutGrids: boolean;
	snap: boolean;
	pagesOpen: boolean;
};

export type BooleanPreference = { [TName in keyof Preferences]: Preferences[TName] extends boolean ? TName : never }[keyof Preferences];

export const DEFAULT_PREFERENCES: Preferences = {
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
const storedPreferences = loadPreferences();

export const preferencesAtom = atom(storedPreferences);

export function setPreferences(patch: Partial<Preferences>): void {
	const store = getDefaultStore();
	const preferences = { ...store.get(preferencesAtom), ...patch };
	const preferencesText = JSON.stringify(preferences);
	localStorage.setItem(STORAGE_KEY, preferencesText);
	store.set(preferencesAtom, preferences);
}

/** Each tab has its own editor and they share the stored preferences, so a change in one tab must reach the others. */
export function followStoredPreferences(): void {
	window.addEventListener("storage", (event) => {
		if (event.key !== STORAGE_KEY) return;
		const preferences = loadPreferences();
		getDefaultStore().set(preferencesAtom, preferences);
	});
}

function loadPreferences(): Preferences {
	try {
		const preferencesText = localStorage.getItem(STORAGE_KEY) ?? "{}";
		return { ...DEFAULT_PREFERENCES, ...JSON.parse(preferencesText) };
	} catch {
		return DEFAULT_PREFERENCES;
	}
}

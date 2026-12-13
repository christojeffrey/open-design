/** The state of the editor's own controls: tool, menus, dialogs, toast and overlays. None of it is in the design files. */
import { atom, getDefaultStore } from "jotai";
import type { Path } from "../core/parse";

export type Tool = "move" | "hand" | "frame" | "section" | "rect" | "text" | "comment";

export type MenuItem = { label: string; shortcut?: string; run?: () => void; danger?: boolean; disabled?: boolean; checked?: boolean; items?: MenuItem[] } | "separator";

export type Modal =
	| { kind: "prompt"; title: string; label: string; value: string; placeholder?: string; submit: string; onSubmit: (value: string) => string | null | undefined }
	| { kind: "confirm"; title: string; message: string; submit: string; danger?: boolean; onSubmit: () => void };

/** The comment thread open on the canvas, or the point of a comment that is not written yet. */
export type CommentThread = { page: string; id: string } | { page: string; frame: string | null; x: number; y: number };

export const toolAtom = atom<Tool>("move");
export const hoverAtom = atom<Path | null>(null);
export const menuAtom = atom<{ x: number; y: number; items: MenuItem[] } | null>(null);
export const modalAtom = atom<Modal | null>(null);
export const paletteOpenAtom = atom(false);
export const shortcutsOpenAtom = atom(false);
export const problemsOpenAtom = atom(false);
export const toastAtom = atom<{ text: string; tone: "info" | "error"; id: number } | null>(null);
/** The frames that play mode went through, by frame key. The last one is on screen. */
export const playStackAtom = atom<string[] | null>(null);
/** Text inline editing on the canvas, started by a tool or a double-click. */
export const editingTextAtom = atom<Path | null>(null);
export const commentThreadAtom = atom<CommentThread | null>(null);
/** Counts the changes of the frame layout, so that the overlays measure the frames again. */
export const layoutVersionAtom = atom(0);

let toastCount = 0;

export function toast(text: string, tone: "info" | "error" = "info"): void {
	const store = getDefaultStore();
	const id = ++toastCount;
	store.set(toastAtom, { text, tone, id });
	setTimeout(() => {
		if (store.get(toastAtom)?.id === id) store.set(toastAtom, null);
	}, tone === "error" ? 6000 : 2500);
}

/** Catches the promise of an event handler, which has no caller to catch it. */
export function toastFailure(error: unknown): void {
	toast(error instanceof Error ? error.message : String(error), "error");
}

export function setTool(tool: Tool): void {
	const store = getDefaultStore();
	store.set(toolAtom, tool);
	store.set(menuAtom, null);
}

export function prompt(options: Omit<Extract<Modal, { kind: "prompt" }>, "kind">): void {
	getDefaultStore().set(modalAtom, { kind: "prompt", ...options });
}

export function confirm(options: Omit<Extract<Modal, { kind: "confirm" }>, "kind">): void {
	getDefaultStore().set(modalAtom, { kind: "confirm", ...options });
}

let layoutFrame = 0;

/** Counts one change of the frame layout per animation frame: each loading frame asks for it. */
export function bumpLayout(): void {
	if (layoutFrame) return;
	layoutFrame = requestAnimationFrame(() => {
		layoutFrame = 0;
		getDefaultStore().set(layoutVersionAtom, (version) => version + 1);
	});
}

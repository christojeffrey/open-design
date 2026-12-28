import { atom, getDefaultStore } from "jotai";
import type { NewComment } from "../core/comments";
import type { Path } from "../core/parse";
import { errorMessage } from "../core/utils";

export type Tool = "move" | "hand" | "frame" | "section" | "rect" | "text" | "comment";

export type MenuItem =
	| "separator"
	| ({ label: string; shortcut?: string; danger?: boolean; disabled?: boolean; checked?: boolean } & ({ run: () => void; items?: never } | { run?: never; items: MenuItem[] }));

export type Modal =
	| { kind: "prompt"; title: string; label: string; value: string; placeholder?: string; submit: string; onSubmit: (value: string) => string | null | undefined }
	| { kind: "confirm"; title: string; message: string; submit: string; danger?: boolean; onSubmit: () => void };

type OpenThread = { pageName: string; id: string };
export type DraftComment = { pageName: string } & Pick<NewComment, "frame" | "x" | "y" | "question">;

type ToastTone = "info" | "error";

export const toolAtom = atom<Tool>("move");
export const hoverAtom = atom<Path | null>(null);
export const menuAtom = atom<{ x: number; y: number; items: MenuItem[] } | null>(null);
export const modalAtom = atom<Modal | null>(null);
export const paletteOpenAtom = atom(false);
export const shortcutsOpenAtom = atom(false);
export const problemsOpenAtom = atom(false);
export const toastAtom = atom<{ text: string; tone: ToastTone; id: number } | null>(null);
/** Null when play mode is off. The last key is the frame on screen. */
export const playFrameKeysAtom = atom<string[] | null>(null);
export const newLayerTextEditAtom = atom<Path | null>(null);
export const commentThreadAtom = atom<OpenThread | DraftComment | null>(null);
export const layoutVersionAtom = atom(0);

let toastCount = 0;
let animationFrameId = 0;

export function toast(text: string, tone: ToastTone = "info"): void {
	const store = getDefaultStore();
	const id = ++toastCount;
	store.set(toastAtom, { text, tone, id });
	const durationMillis = tone === "error" ? 6000 : 2500;
	setTimeout(() => {
		if (store.get(toastAtom)?.id === id) store.set(toastAtom, null);
	}, durationMillis);
}

export function toastFailure(error: unknown): void {
	const message = errorMessage(error);
	toast(message, "error");
}

export async function toastResponse(response: Response): Promise<void> {
	const message = await response.text();
	toast(message, "error");
}

export function setTool(tool: Tool): void {
	const store = getDefaultStore();
	store.set(toolAtom, tool);
	store.set(menuAtom, null);
}

export function toggleCommentTool(): void {
	const isCommenting = getDefaultStore().get(toolAtom) === "comment";
	setTool(isCommenting ? "move" : "comment");
}

export function prompt(options: Omit<Extract<Modal, { kind: "prompt" }>, "kind">): void {
	getDefaultStore().set(modalAtom, { kind: "prompt", ...options });
}

export function confirm(options: Omit<Extract<Modal, { kind: "confirm" }>, "kind">): void {
	getDefaultStore().set(modalAtom, { kind: "confirm", ...options });
}

/** Counts one change of the frame layout per animation frame: each loading frame asks for it. */
export function bumpLayout(): void {
	if (animationFrameId) return;
	animationFrameId = requestAnimationFrame(() => {
		animationFrameId = 0;
		getDefaultStore().set(layoutVersionAtom, (version) => version + 1);
	});
}

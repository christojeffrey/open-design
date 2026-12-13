import { getDefaultStore } from "jotai";
import { applyToEach, insertMany, renameTakenIds, setAttribute, sortForRemoval, unindentedNodeMarkup } from "../core/edit";
import { DEFAULT_FRAME_SIZE, FRAME_GAP, framesRightEdge } from "../core/frames";
import { type ElementNode, type Path, ParseError, numberAttribute, childPath, elements, parse, escapeElementText, DOCUMENT_ROOT } from "../core/parse";
import type { Page } from "../core/project";
import { deleteSelection, isPositioned, nodeAtPath, topSelectedPaths } from "./actions";
import { insertTarget } from "./insert-actions";
import { edit } from "./page-edits";
import { currentPageAtom, primarySelectionAtom } from "./project.atoms";
import { toast } from "./ui.atoms";

const store = getDefaultStore();
let clipboardMarkup = "";

export function copySelection(): string | null {
	const page = store.get(currentPageAtom);
	const paths = topSelectedPaths();
	if (!page || paths.length === 0) return null;
	const pathsInPageOrder = sortForRemoval(paths).reverse();
	const copiedMarkup = pathsInPageOrder.map((path) => unindentedNodeMarkup(page.text, path));
	clipboardMarkup = copiedMarkup.join("\n");
	navigator.clipboard?.writeText(clipboardMarkup).catch(() => {});
	toast(paths.length === 1 ? "Copied" : `Copied ${paths.length} layers`);
	return clipboardMarkup;
}

export function cutSelection(): void {
	if (copySelection()) deleteSelection();
}

/** Pastes design markup, or plain text as a paragraph. */
export function paste(text: string = clipboardMarkup): void {
	const page = store.get(currentPageAtom);
	if (!page?.designTree || !text.trim()) return;
	const { markup, nodes } = readPastedText(text);
	const selection = store.get(primarySelectionAtom);
	if (nodes.every(isPositioned)) return pastePositioned(page, selection, markup, nodes);
	const target = insertTarget(selection);
	if (!target) return toast("Select a frame or a layer to paste into", "error");
	edit((pageText) => insertMany(pageText, target.parent, target.index, markup));
}

function readPastedText(text: string): { markup: string; nodes: ElementNode[] } {
	const trimmedText = text.trim();
	let nodes: ElementNode[] = [];
	try {
		const designTree = parse(trimmedText);
		nodes = elements(designTree.children);
	} catch (error) {
		if (!(error instanceof ParseError)) throw error;
	}
	if (nodes.length > 0) return { markup: trimmedText, nodes };
	const paragraphMarkup = `<p>${escapeElementText(trimmedText)}</p>`;
	const paragraphTree = parse(paragraphMarkup);
	return { markup: paragraphMarkup, nodes: elements(paragraphTree.children) };
}

/** Frames go to the right of the frames of the selected section. Other positioned nodes go to the top level. */
function pastePositioned(page: Page, selection: Path | null, markup: string, nodes: ElementNode[]): void {
	const frameIds = page.frames.map((frame) => frame.id);
	const takenIds = new Set(frameIds);
	const renamedMarkup = renameTakenIds(markup, takenIds);
	const onlyFrames = nodes.every((node) => node.tag === "Frame");
	const sectionPath = selection?.split(".")[0] ?? null;
	const sectionNode = nodeAtPath(sectionPath, page);
	if (onlyFrames && sectionNode?.tag === "Section" && sectionPath !== null) {
		const sectionX = numberAttribute(sectionNode, "x");
		const sectionFrames = page.frames.filter((frame) => frame.sectionPath === sectionPath);
		const framesRight = framesRightEdge(sectionFrames, sectionX);
		let x = Math.max(0, framesRight) + FRAME_GAP;
		const framePlaces = nodes.map((node, index) => {
			const path = childPath(DOCUMENT_ROOT, index);
			const framePlace = { path, x };
			x += numberAttribute(node, "w", DEFAULT_FRAME_SIZE.w) + FRAME_GAP;
			return framePlace;
		});
		const placedMarkup = applyToEach(renamedMarkup, framePlaces, (edited, framePlace) => setAttribute(edited, framePlace.path, "x", framePlace.x));
		const childCount = elements(sectionNode.children).length;
		edit((pageText) => insertMany(pageText, sectionPath, childCount, placedMarkup));
		return;
	}
	const topLevelCount = elements(page.designTree?.children ?? []).length;
	edit((pageText) => insertMany(pageText, DOCUMENT_ROOT, topLevelCount, renamedMarkup));
}

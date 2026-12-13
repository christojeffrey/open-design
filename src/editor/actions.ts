import { getDefaultStore } from "jotai";
import { nodeClasses, applyToEach, duplicateNode, moveNode, pathAfterInsert, sortForRemoval, removeAttribute, removeNode, setAttribute, setAttributes, setClasses, unwrapNode, wrapNodes } from "../core/edit";
import type { Offset, Point } from "../core/geometry";
import { type ElementNode, type Path, numberAttribute, stringAttribute, childPath, childPaths, elements, isComponentTag, nodeAt, parentPath, isWithin, hasAttribute, childIndex } from "../core/parse";
import type { Page } from "../core/project";
import { canHaveChildren } from "../core/render";
import { nodeCanvasRect } from "./boxes";
import { edit } from "./page-edits";
import { currentPageAtom, primarySelectionAtom, projectAtom, select, selectedPathsAtom } from "./project.atoms";
import { prompt, toast } from "./ui.atoms";

const POSITIONED_TAGS = new Set(["Frame", "Section", "Component"]);
const store = getDefaultStore();

// ── Selection helpers ───────────────────────────────────────────

export function nodeAtPath(path: Path | null, page: Page | undefined = store.get(currentPageAtom)): ElementNode | undefined {
	return page?.designTree && path ? nodeAt(page.designTree, path) : undefined;
}

export function isPositioned(node: ElementNode | undefined): boolean {
	return !!node && POSITIONED_TAGS.has(node.tag);
}

/** The selected paths without those inside another selected node. */
export function topSelectedPaths(): Path[] {
	const selectedPaths = store.get(selectedPathsAtom);
	return selectedPaths.filter((path) => !selectedPaths.some((otherPath) => otherPath !== path && isWithin(path, otherPath)));
}

/** A component set without x/y has an automatic place. */
export function nodePosition(path: Path, node: ElementNode): Point {
	if (node.tag === "Component" && !hasAttribute(node, "x")) {
		const rect = nodeCanvasRect(path);
		if (rect) return { x: Math.round(rect.x), y: Math.round(rect.y) };
	}
	return { x: numberAttribute(node, "x"), y: numberAttribute(node, "y") };
}

// ── Edit commands ───────────────────────────────────────────────

export function deleteSelection(): void {
	const paths = topSelectedPaths();
	if (paths.length === 0) return;
	const parent = parentPath(paths[0]);
	// A removal elsewhere can shift the path of the parent, so the parent is selected only when it is the direct parent of every removed node.
	const sharedParent = paths.every((path) => parentPath(path) === parent) ? parent : null;
	const removalOrder = sortForRemoval(paths);
	edit((text) => ({ text: applyToEach(text, removalOrder, removeNode), paths: [] }));
	if (sharedParent && nodeAtPath(sharedParent)) select(sharedParent);
}

export function duplicateSelection(): void {
	const selectedPaths = topSelectedPaths();
	const paths = sortForRemoval(selectedPaths);
	if (paths.length === 0) return;
	edit((text) => {
		let nextText = text;
		let copyPaths: Path[] = [];
		for (const selectedPath of paths) {
			const copy = duplicateNode(nextText, selectedPath);
			nextText = copy.text;
			copyPaths = copyPaths.map((earlierPath) => pathAfterInsert(earlierPath, copy.path));
			copyPaths.push(copy.path);
		}
		return { text: nextText, paths: copyPaths };
	});
}

/** Moves the selection one place earlier or later among its siblings. */
export function shiftSelection(delta: -1 | 1): void {
	const selection = store.get(primarySelectionAtom);
	const page = store.get(currentPageAtom);
	if (!selection || !page?.designTree) return;
	const parent = parentPath(selection);
	const index = childIndex(selection);
	const siblings = childElements(parent, page);
	const newIndex = index + delta;
	if (newIndex < 0 || newIndex >= siblings.length) return;
	const insertionIndex = delta > 0 ? newIndex + 1 : newIndex;
	edit((text) => moveNode(text, selection, parent, insertionIndex));
}

export function moveOrReorderSelection({ dx, dy }: Offset): void {
	const selection = store.get(primarySelectionAtom);
	const node = nodeAtPath(selection);
	if (!node) return;
	if (isPositioned(node)) nudgeSelection({ dx, dy });
	else shiftSelection(dx + dy < 0 ? -1 : 1);
}

export function groupSelection(): void {
	const selection = groupableSelectionOrToast();
	if (selection) edit((text) => wrapNodes(text, selection.paths, "<div>"));
}

/** One container that has children becomes the flex column itself. */
export function wrapSelectionInFlex(): void {
	const selection = groupableSelectionOrToast();
	if (!selection) return;
	const [node] = selection.nodes;
	if (selection.paths.length === 1) {
		const classes = nodeClasses(node);
		const { components } = store.get(projectAtom);
		if (canHaveChildren(node, components) && !isComponentTag(node.tag) && !classes.includes("flex") && elements(node.children).length > 0) {
			edit((text) => setClasses(text, selection.paths[0], ["flex", "flex-col", "gap-2", ...classes]));
			return;
		}
	}
	edit((text) => wrapNodes(text, selection.paths, '<div class="flex flex-col gap-2">'));
}

export function ungroupSelection(): void {
	const selection = store.get(primarySelectionAtom);
	const node = nodeAtPath(selection);
	if (!node || !selection || isPositioned(node) || isComponentTag(node.tag) || elements(node.children).length === 0) {
		return toast("Select a group to ungroup", "error");
	}
	edit((text) => {
		const childCount = elements(node.children).length;
		const unwrapped = unwrapNode(text, selection);
		const parent = parentPath(selection);
		const index = childIndex(selection);
		return { text: unwrapped.text, paths: childPaths(parent, index, childCount) };
	});
}

export function toggleAttribute(name: "hidden" | "locked", paths = topSelectedPaths()): void {
	const page = store.get(currentPageAtom);
	if (paths.length === 0) return;
	const allHaveAttribute = paths.every((path) => {
		const node = nodeAtPath(path, page);
		return !!node && hasAttribute(node, name);
	});
	const toggle = (text: string, path: Path) => (allHaveAttribute ? removeAttribute(text, path, name) : setAttribute(text, path, name, true));
	edit((text) => applyToEach(text, paths, toggle));
}

export function selectAll(): void {
	const selection = store.get(primarySelectionAtom);
	const page = store.get(currentPageAtom);
	if (!page?.designTree) return;
	const parent = selection ? parentPath(selection) : null;
	if (selection && parent !== null) {
		const siblingCount = childElements(parent, page).length;
		const siblingPaths = childPaths(parent, 0, siblingCount);
		store.set(selectedPathsAtom, siblingPaths);
		return;
	}
	const framePaths = page.frames.map((frame) => frame.path);
	store.set(selectedPathsAtom, framePaths);
}

export function selectChildren(): void {
	const selection = store.get(primarySelectionAtom);
	const node = nodeAtPath(selection);
	if (!node || !selection) return;
	const childCount = elements(node.children).length;
	if (!childCount) return;
	const paths = childPaths(selection, 0, childCount);
	store.set(selectedPathsAtom, paths);
}

export function selectParent(): void {
	const selection = store.get(primarySelectionAtom);
	const parent = selection ? parentPath(selection) : null;
	select(parent);
}

export function selectSibling(delta: 1 | -1): void {
	const selection = store.get(primarySelectionAtom);
	if (!selection) return;
	const parent = parentPath(selection);
	const page = store.get(currentPageAtom);
	const siblings = childElements(parent, page);
	const index = (childIndex(selection) + delta + siblings.length) % siblings.length;
	const siblingPath = childPath(parent, index);
	select(siblingPath);
}

export function renameSelection(): void {
	const selection = store.get(primarySelectionAtom);
	const node = nodeAtPath(selection);
	if (!node || !selection) return;
	const nodeKind = isPositioned(node) ? node.tag.toLowerCase() : "layer";
	const currentName = stringAttribute(node, "name") ?? "";
	prompt({
		title: `Rename ${nodeKind}`,
		label: "Name",
		value: currentName,
		submit: "Rename",
		onSubmit: (name) => {
			edit((text) => setAttributes(text, selection, { name: name || null }));
			return null;
		},
	});
}

function childElements(parent: Path | null, page: Page | undefined): ElementNode[] {
	const container = parent === null ? page?.designTree : nodeAtPath(parent, page);
	return elements(container?.children ?? []);
}

function nudgeSelection({ dx, dy }: Offset): void {
	const page = store.get(currentPageAtom);
	const positions = topSelectedPaths().flatMap((path) => {
		const node = nodeAtPath(path, page);
		return node && isPositioned(node) ? [{ path, ...nodePosition(path, node) }] : [];
	});
	if (positions.length === 0) return;
	edit((text) => applyToEach(text, positions, (edited, position) => setAttributes(edited, position.path, { x: position.x + dx, y: position.y + dy })));
}

function groupableSelectionOrToast(): { paths: Path[]; nodes: ElementNode[] } | null {
	const page = store.get(currentPageAtom);
	const paths = topSelectedPaths();
	if (paths.length === 0) return null;
	const nodes = paths.map((path) => nodeAtPath(path, page)).filter((node) => node !== undefined);
	if (nodes.length !== paths.length || nodes.some(isPositioned)) {
		toast("Group works on layers inside a frame", "error");
		return null;
	}
	return { paths, nodes };
}

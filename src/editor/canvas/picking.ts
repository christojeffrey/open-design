import { getDefaultStore } from "jotai";
import { type Path, parentPath } from "../../core/parse";
import { primarySelectionAtom } from "../project.atoms";

/** The ancestors of `path` inside `root`, from the child of `root` down to `path`. */
function ancestorsInside(path: Path, root: Path): Path[] {
	if (path === root) return [root];
	const parts = path.split(".");
	const depth = root.split(".").length;
	const chain: Path[] = [];
	for (let index = depth + 1; index <= parts.length; index++) chain.push(parts.slice(0, index).join("."));
	return chain;
}

/** Figma's click rule: a click picks the child of the frame, or a sibling of the selection; ⌘ picks the deepest layer. */
export function pickPath(hit: Path, root: Path, deep: boolean): Path {
	if (deep || hit === root) return hit;
	const chain = ancestorsInside(hit, root);
	const selection = getDefaultStore().get(primarySelectionAtom);
	if (selection && selection !== root) {
		const sameLevel = chain.find((path) => parentPath(path) === parentPath(selection));
		if (sameLevel) return sameLevel;
	}
	return chain[0];
}

/** One level deeper than the selection, toward the hit layer. */
export function deeperPath(hit: Path, root: Path): Path | null {
	const selection = getDefaultStore().get(primarySelectionAtom);
	if (!selection) return null;
	const chain = ancestorsInside(hit, root);
	if (selection === root) return chain[0] ?? null;
	return chain.find((path) => parentPath(path) === selection) ?? null;
}

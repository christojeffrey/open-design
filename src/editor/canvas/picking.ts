import { getDefaultStore } from "jotai";
import { type Path, parentPath } from "../../core/parse";
import { primarySelectionAtom } from "../project.atoms";

/** Figma's click rule: a click picks the child of the frame, or a sibling of the selection; ⌘ picks the deepest layer. */
export function pathToSelect(hitPath: Path, rootPath: Path, { deepest }: { deepest: boolean }): Path {
	if (deepest || hitPath === rootPath) return hitPath;
	const ancestorPaths = pathsBelow(rootPath, hitPath);
	const selection = getDefaultStore().get(primarySelectionAtom);
	if (selection && selection !== rootPath) {
		const sameLevel = ancestorPaths.find((path) => parentPath(path) === parentPath(selection));
		if (sameLevel) return sameLevel;
	}
	return ancestorPaths[0];
}

export function oneLevelDeeperPath(hitPath: Path, rootPath: Path): Path | null {
	const selection = getDefaultStore().get(primarySelectionAtom);
	if (!selection) return null;
	const ancestorPaths = pathsBelow(rootPath, hitPath);
	if (selection === rootPath) return ancestorPaths[0] ?? null;
	return ancestorPaths.find((path) => parentPath(path) === selection) ?? null;
}

/** The paths from the child of `rootPath` down to `path`; only the root when `path` is the root. */
function pathsBelow(rootPath: Path, path: Path): Path[] {
	if (path === rootPath) return [rootPath];
	const parts = path.split(".");
	const depth = rootPath.split(".").length;
	const paths: Path[] = [];
	for (let index = depth + 1; index <= parts.length; index++) {
		const ancestorPath = parts.slice(0, index).join(".");
		paths.push(ancestorPath);
	}
	return paths;
}

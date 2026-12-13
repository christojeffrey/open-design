import { getDefaultStore } from "jotai";
import { type PropertyId, writeProperty } from "../../core/classes";
import { applyToEach, nodeClasses, removeAttribute, setAttribute, setClasses, setText } from "../../core/edit";
import type { AttributeValue, Path } from "../../core/parse";
import { nodeAtPath } from "../actions";
import { edit } from "../page-edits";
import { currentPageAtom } from "../project.atoms";

export function editClasses(paths: Path[], change: (classes: string[]) => string[]): void {
	const page = getDefaultStore().get(currentPageAtom);
	edit((text) =>
		applyToEach(text, paths, (edited, path) => {
			const node = nodeAtPath(path, page);
			if (!node) return edited;
			const classes = nodeClasses(node);
			const nextClasses = change(classes);
			return setClasses(edited, path, nextClasses);
		}),
	);
}

export function setProperty(paths: Path[], id: PropertyId, value: string | null): void {
	editClasses(paths, (classes) => writeProperty(classes, id, value));
}

/** Null and an empty string remove the attribute. */
export function setOrRemoveAttribute(path: Path, name: string, value: AttributeValue | null): void {
	edit((text) => (value === null || value === "" ? removeAttribute(text, path, name) : setAttribute(text, path, name, value)));
}

export function setLayerText(path: Path, plainText: string): void {
	edit((text) => setText(text, path, plainText));
}

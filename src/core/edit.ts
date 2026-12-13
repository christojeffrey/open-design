/**
 * Text edits on the text of a `.design.jsx` file. Each edit splices only the text it changes,
 * so the lines that an edit does not touch stay as they are.
 */
import { type AttributeValue, type DesignTree, type ElementNode, type Path, attributeValue, childPath, childPaths, elements, nodeAt, parentPath, parse, isWithin, childIndex, escapeElementText } from "./parse";
import { FRAME_GAP } from "./frames";
import { firstFreeSuffix } from "./utils";

const ATTRIBUTE_ORDER = ["id", "name", "src", "active", "label"];
const ATTRIBUTE_ORDER_LAST = ["goto", "x", "y", "w", "h", "class"];

export function applyToEach<TItem>(text: string, items: TItem[], edit: (text: string, item: TItem) => string): string {
	return items.reduce((edited, item) => edit(edited, item), text);
}

export function parseElement(text: string, path: Path): ElementNode {
	const designTree = parse(text);
	return requireElement(designTree, path);
}

export function setAttribute(text: string, path: Path, name: string, value: AttributeValue): string {
	const node = parseElement(text, path);
	const existing = node.attributes.find((attribute) => attribute.name === name);
	const formattedValue = formatValue(value);
	const attributeText = `${name}${formattedValue}`;
	if (existing) return splice(text, existing.start, existing.end, attributeText);
	const rank = attributeRank(name);
	const after = node.attributes.find((attribute) => attributeRank(attribute.name) > rank);
	if (after) return splice(text, after.start, after.start, `${attributeText} `);
	const last = node.attributes[node.attributes.length - 1];
	const offset = last ? last.end : node.start + 1 + node.tag.length;
	return splice(text, offset, offset, ` ${attributeText}`);
}

export function removeAttribute(text: string, path: Path, name: string): string {
	const node = parseElement(text, path);
	const existing = node.attributes.find((attribute) => attribute.name === name);
	if (!existing) return text;
	let start = existing.start;
	while (start > 0 && /[ \t]/.test(text[start - 1])) start--;
	return splice(text, start, existing.end, "");
}

export function setAttributes(text: string, path: Path, values: Record<string, AttributeValue | null>): string {
	const changes = Object.entries(values);
	return applyToEach(text, changes, (edited, [name, value]) => (value === null ? removeAttribute(edited, path, name) : setAttribute(edited, path, name, value)));
}

export function setText(text: string, path: Path, plainText: string): string {
	const escaped = escapeElementText(plainText);
	const node = parseElement(text, path);
	if (node.selfClosing) {
		const start = offsetBeforeSelfClose(text, node);
		return splice(text, start, node.end, `>${escaped}</${node.tag}>`);
	}
	const textNodes = node.children.filter((child) => child.type === "text");
	if (node.children.length > 0 && textNodes.length === node.children.length) {
		return splice(text, textNodes[0].start, textNodes[textNodes.length - 1].end, escaped);
	}
	if (node.children.length === 0) {
		return splice(text, node.openTagClose + 1, node.closeStart, escaped);
	}
	throw new Error(`<${node.tag}> has element children; edit its text children instead`);
}

export function removeNode(text: string, path: Path): string {
	const node = parseElement(text, path);
	if (isAloneOnItsLines(text, node)) {
		const start = lineStart(text, node.start);
		const lastLineEnd = lineEnd(text, node.end);
		const end = Math.min(lastLineEnd + 1, text.length);
		return splice(text, start, end, "");
	}
	return splice(text, node.start, node.end, "");
}

/** `markup` is an unindented element. A null `parent` is the document root. */
export function insertNode(
	text: string,
	parent: Path | null,
	index: number,
	markup: string,
): { text: string; path: Path } {
	const designTree = parse(text);
	const unit = indentUnit(text);
	const parentChildren = parent === null ? designTree.children : requireElement(designTree, parent).children;
	const siblings = elements(parentChildren);
	const cappedIndex = Math.min(index, siblings.length);
	const insertIndex = Math.max(0, cappedIndex);
	const path = childPath(parent, insertIndex);

	if (insertIndex < siblings.length) {
		const before = siblings[insertIndex];
		const indent = indentAt(text, before.start);
		const offset = lineStart(text, before.start);
		const indented = reindent(markup, indent);
		return { text: splice(text, offset, offset, `${indented}\n`), path };
	}
	if (parent === null) {
		const textWithoutTrailingSpace = text.replace(/\s*$/, "");
		const gap = textWithoutTrailingSpace ? "\n\n" : "";
		return { text: `${textWithoutTrailingSpace}${gap}${markup}\n`, path };
	}
	const node = requireElement(designTree, parent);
	const parentIndent = indentAt(text, node.start);
	const indented = reindent(markup, parentIndent + unit);
	if (node.selfClosing) {
		const start = offsetBeforeSelfClose(text, node);
		const childAndCloseTagMarkup = `>\n${indented}\n${parentIndent}</${node.tag}>`;
		return { text: splice(text, start, node.end, childAndCloseTagMarkup), path };
	}
	const closeLineStart = lineStart(text, node.closeStart);
	const closeOnOwnLine = text.slice(closeLineStart, node.closeStart).trim() === "";
	if (closeOnOwnLine) {
		return { text: splice(text, closeLineStart, closeLineStart, `${indented}\n`), path };
	}
	return { text: splice(text, node.closeStart, node.closeStart, `\n${indented}\n${parentIndent}`), path };
}

/** `index` counts the siblings before the move. */
export function moveNode(text: string, from: Path, toParent: Path | null, index: number): { text: string; path: Path } {
	const node = parseElement(text, from);
	if (toParent !== null && isWithin(toParent, from)) {
		throw new Error("cannot move an element into itself");
	}
	const fromParent = parentPath(from);
	const fromIndex = childIndex(from);
	const markup = unindentedMarkup(text, node);
	const removed = removeNode(text, from);
	const insertIndex = fromParent === toParent && fromIndex < index ? index - 1 : index;
	const toParentAfterRemoval = toParent === null ? null : pathAfterRemove(toParent, from);
	return insertNode(removed, toParentAfterRemoval, insertIndex, markup);
}

export function pathAfterInsert(path: Path, inserted: Path): Path {
	const pathIndices = path.split(".").map(Number);
	const insertedIndices = inserted.split(".").map(Number);
	if (pathIndices.length < insertedIndices.length) return path;
	for (let index = 0; index < insertedIndices.length - 1; index++) if (pathIndices[index] !== insertedIndices[index]) return path;
	const depth = insertedIndices.length - 1;
	if (pathIndices[depth] >= insertedIndices[depth]) pathIndices[depth]++;
	return pathIndices.join(".");
}

export function duplicateNode(text: string, path: Path): { text: string; path: Path } {
	const node = parseElement(text, path);
	let markup = unindentedMarkup(text, node);
	if (node.tag === "Frame" || node.tag === "Section") {
		const idMatches = text.matchAll(/\bid="([^"]+)"/g);
		const ids = [...idMatches].map((match) => match[1]);
		const takenIds = new Set(ids);
		markup = renameTakenIds(markup, takenIds);
		const x = node.attributes.find((attribute) => attribute.name === "x");
		const widthAttribute = node.attributes.find((attribute) => attribute.name === "w");
		if (node.tag === "Frame" && typeof x?.value === "number" && typeof widthAttribute?.value === "number") {
			markup = markup.replace(/\bx=\{-?[\d.]+\}/, `x={${x.value + widthAttribute.value + FRAME_GAP}}`);
		}
	}
	const parent = parentPath(path);
	const index = childIndex(path) + 1;
	return insertNode(text, parent, index, markup);
}

/** Removes the old component's props. `keptAttributes` and the children stay. */
export function swapComponent(text: string, path: Path, component: string, keptAttributes: string[]): string {
	const node = parseElement(text, path);
	const props = node.attributes.filter((attribute) => !keptAttributes.includes(attribute.name));
	const withoutProps = applyToEach(text, props, (edited, attribute) => removeAttribute(edited, path, attribute.name));
	return setTag(withoutProps, path, component);
}

export function setTag(text: string, path: Path, tag: string): string {
	const node = parseElement(text, path);
	const textWithRenamedCloseTag = node.selfClosing ? text : splice(text, node.closeStart + 2, node.closeStart + 2 + node.tag.length, tag);
	return splice(textWithRenamedCloseTag, node.start + 1, node.start + 1 + node.tag.length, tag);
}

// ── Classes ─────────────────────────────────────────────────────

export function nodeClasses(node: ElementNode): string[] {
	const value = attributeValue(node, "class");
	return typeof value === "string" ? value.split(/\s+/).filter(Boolean) : [];
}

export function setClasses(text: string, path: Path, classes: string[]): string {
	if (classes.length === 0) return removeAttribute(text, path, "class");
	const value = classes.join(" ");
	return setAttribute(text, path, "class", value);
}

// ── Markup, replace, group, ungroup ─────────────────────────────

export function unindentedNodeMarkup(text: string, path: Path): string {
	const node = parseElement(text, path);
	return unindentedMarkup(text, node);
}

/** `markup` is unindented. It takes the element's indent. */
export function replaceNode(text: string, path: Path, markup: string): string {
	const node = parseElement(text, path);
	const indent = indentAt(text, node.start);
	const indentedMarkup = reindent(markup, indent).slice(indent.length);
	return splice(text, node.start, node.end, indentedMarkup);
}

/** Sorts paths so that later siblings and deeper nodes come first: safe order for removals. */
export function sortForRemoval(paths: Path[]): Path[] {
	const indices = (path: Path) => path.split(".").map(Number);
	return [...paths].sort((first, second) => {
		const firstIndices = indices(first);
		const secondIndices = indices(second);
		const depth = Math.max(firstIndices.length, secondIndices.length);
		for (let index = 0; index < depth; index++) {
			if (firstIndices[index] === undefined) return 1;
			if (secondIndices[index] === undefined) return -1;
			if (firstIndices[index] !== secondIndices[index]) return secondIndices[index] - firstIndices[index];
		}
		return 0;
	});
}

/** `openTag` is the open tag, for example `<div class="flex">`. */
export function wrapNodes(text: string, paths: Path[], openTag: string): { text: string; path: Path } {
	const parent = parentPath(paths[0]);
	if (paths.some((path) => parentPath(path) !== parent)) throw new Error("select siblings to group them");
	const removalPaths = sortForRemoval(paths);
	const pathsInDocumentOrder = [...removalPaths].reverse();
	const markups = pathsInDocumentOrder.map((path) => unindentedNodeMarkup(text, path));
	const firstIndex = childIndex(pathsInDocumentOrder[0]);
	const removed = applyToEach(text, removalPaths, removeNode);
	const tag = openTag.slice(1).split(/[\s>]/)[0];
	const unit = indentUnit(text);
	const body = markups.map((markup) => reindent(markup, unit)).join("\n");
	return insertNode(removed, parent, firstIndex, `${openTag}\n${body}\n</${tag}>`);
}

export function unwrapNode(text: string, path: Path): { text: string; path: Path } {
	const node = parseElement(text, path);
	if (node.children.some((child) => child.type === "text")) throw new Error(`<${node.tag}> has its own text; move the text into a layer first`);
	const children = elements(node.children);
	const markups = children.map((child) => unindentedMarkup(text, child));
	const parent = parentPath(path);
	const index = childIndex(path);
	const removed = removeNode(text, path);
	// Each one goes in at the same index, so the last one goes first.
	const reversedMarkups = [...markups].reverse();
	const unwrapped = applyToEach(removed, reversedMarkups, (edited, markup) => insertNode(edited, parent, index, markup).text);
	return { text: unwrapped, path: childPath(parent, index) };
}

/** Renames each Frame or Section id that `takenIds` or an earlier element of `markup` has. */
export function renameTakenIds(markup: string, takenIds: ReadonlySet<string>): string {
	const usedIds = new Set(takenIds);
	return markup.replace(/(<(?:Frame|Section)\b[^>]*\bid=")([^"]+)(")/g, (all, before: string, id: string, after: string) => {
		if (!usedIds.has(id)) {
			usedIds.add(id);
			return all;
		}
		const idStem = id.replace(/-\d+$/, "");
		const suffix = firstFreeSuffix(2, (candidate) => usedIds.has(`${idStem}-${candidate}`));
		usedIds.add(`${idStem}-${suffix}`);
		return `${before}${idStem}-${suffix}${after}`;
	});
}

export function insertMany(text: string, parent: Path | null, index: number, markup: string): { text: string; paths: Path[] } {
	const markupTree = parse(markup);
	const insertedCount = elements(markupTree.children).length;
	const trimmedMarkup = markup.trim();
	const inserted = insertNode(text, parent, index, trimmedMarkup);
	const firstIndex = childIndex(inserted.path);
	const paths = childPaths(parent, firstIndex, insertedCount);
	return { text: inserted.text, paths };
}

function attributeRank(name: string): number {
	const first = ATTRIBUTE_ORDER.indexOf(name);
	if (first >= 0) return first;
	const last = ATTRIBUTE_ORDER_LAST.indexOf(name);
	if (last >= 0) return 100 + last;
	return 50;
}

function formatValue(value: AttributeValue): string {
	if (value === true) return "";
	if (typeof value === "number") return `={${Math.round(value * 100) / 100}}`;
	const quote = value.includes('"') ? "'" : '"';
	return `=${quote}${value}${quote}`;
}

function splice(text: string, start: number, end: number, replacement: string): string {
	return text.slice(0, start) + replacement + text.slice(end);
}

function requireElement(designTree: DesignTree, path: Path): ElementNode {
	const node = nodeAt(designTree, path);
	if (!node) throw new Error(`no element at path ${path}`);
	return node;
}

function indentUnit(text: string): string {
	const match = /\n( +|\t)\S/.exec(text);
	if (!match) return "\t";
	return match[1].startsWith("\t") ? "\t" : match[1];
}

function lineStart(text: string, offset: number): number {
	return text.lastIndexOf("\n", offset - 1) + 1;
}

function lineEnd(text: string, offset: number): number {
	const index = text.indexOf("\n", offset);
	return index < 0 ? text.length : index;
}

function indentAt(text: string, offset: number): string {
	const start = lineStart(text, offset);
	const end = lineEnd(text, offset);
	const line = text.slice(start, end);
	const content = line.trimStart();
	return line.slice(0, line.length - content.length);
}

function offsetBeforeSelfClose(text: string, node: ElementNode): number {
	let end = node.openTagClose;
	while (end > 0 && /\s/.test(text[end - 1])) end--;
	return end;
}

function isAloneOnItsLines(text: string, node: ElementNode): boolean {
	const firstLineStart = lineStart(text, node.start);
	const lastLineEnd = lineEnd(text, node.end);
	const before = text.slice(firstLineStart, node.start);
	const after = text.slice(node.end, lastLineEnd);
	return before.trim() === "" && after.trim() === "";
}

function unindentedMarkup(text: string, node: ElementNode): string {
	const indent = indentAt(text, node.start);
	const markup = text.slice(node.start, node.end);
	return markup
		.split("\n")
		.map((line, index) => (index > 0 && line.startsWith(indent) ? line.slice(indent.length) : line))
		.join("\n");
}

function reindent(markup: string, indent: string): string {
	return markup
		.split("\n")
		.map((line) => (line.trim() === "" ? line : indent + line))
		.join("\n");
}

function pathAfterRemove(path: Path, removed: Path): Path {
	const removedParts = removed.split(".");
	const parts = path.split(".");
	const depth = removedParts.length - 1;
	const sameParent = removedParts.slice(0, depth).every((part, index) => parts[index] === part);
	if (parts.length > depth && sameParent && Number(parts[depth]) > Number(removedParts[depth])) {
		const index = Number(parts[depth]);
		parts[depth] = String(index - 1);
	}
	return parts.join(".");
}

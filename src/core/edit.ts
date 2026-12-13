/**
 * Text edits on a `.design.jsx` source. Each edit splices only the text it changes,
 * so the lines that an edit does not touch stay as they are.
 */
import { type AttributeValue, type DesignTree, type ElementNode, type Path, childPath, elements, nodeAt, parentPath, parse, isWithin, childIndex, escapeElementText } from "./parse";

const ATTR_ORDER = ["id", "name", "src", "active", "label"];
const ATTR_ORDER_LAST = ["goto", "x", "y", "w", "h", "class"];

function rank(name: string): number {
	const first = ATTR_ORDER.indexOf(name);
	if (first >= 0) return first;
	const last = ATTR_ORDER_LAST.indexOf(name);
	if (last >= 0) return 100 + last;
	return 50;
}

function formatValue(value: AttributeValue): string {
	if (value === true) return "";
	if (typeof value === "number") return `={${Math.round(value * 100) / 100}}`;
	const quote = value.includes('"') ? "'" : '"';
	return `=${quote}${value}${quote}`;
}

function splice(source: string, start: number, end: number, text: string): string {
	return source.slice(0, start) + text + source.slice(end);
}

function mustFind(designTree: DesignTree, path: Path): ElementNode {
	const node = nodeAt(designTree, path);
	if (!node) throw new Error(`no element at path ${path}`);
	return node;
}

function indentUnit(source: string): string {
	const match = /\n( +|\t)\S/.exec(source);
	if (!match) return "\t";
	return match[1].startsWith("\t") ? "\t" : match[1];
}

function lineStart(source: string, offset: number): number {
	return source.lastIndexOf("\n", offset - 1) + 1;
}

function lineEnd(source: string, offset: number): number {
	const index = source.indexOf("\n", offset);
	return index < 0 ? source.length : index;
}

function indentAt(source: string, offset: number): string {
	const line = source.slice(lineStart(source, offset), lineEnd(source, offset));
	return line.slice(0, line.length - line.trimStart().length);
}

/** The offset after the last attribute of a self-closing tag, before ` />`. */
function selfClosingTagEnd(source: string, node: ElementNode): number {
	let end = node.openTagClose;
	while (end > 0 && /\s/.test(source[end - 1])) end--;
	return end;
}

/** True when the node is the only thing on its first and last line. */
function ownsLines(source: string, node: ElementNode): boolean {
	const before = source.slice(lineStart(source, node.start), node.start);
	const after = source.slice(node.end, lineEnd(source, node.end));
	return before.trim() === "" && after.trim() === "";
}

export function setAttribute(source: string, path: Path, name: string, value: AttributeValue): string {
	const node = mustFind(parse(source), path);
	const existing = node.attributes.find((attribute) => attribute.name === name);
	const text = `${name}${formatValue(value)}`;
	if (existing) return splice(source, existing.start, existing.end, text);
	const after = node.attributes.find((attribute) => rank(attribute.name) > rank(name));
	if (after) return splice(source, after.start, after.start, `${text} `);
	const last = node.attributes[node.attributes.length - 1];
	const at = last ? last.end : node.start + 1 + node.tag.length;
	return splice(source, at, at, ` ${text}`);
}

export function removeAttribute(source: string, path: Path, name: string): string {
	const node = mustFind(parse(source), path);
	const existing = node.attributes.find((attribute) => attribute.name === name);
	if (!existing) return source;
	let start = existing.start;
	while (start > 0 && /[ \t]/.test(source[start - 1])) start--;
	return splice(source, start, existing.end, "");
}

export function setAttributes(source: string, path: Path, values: Record<string, AttributeValue | null>): string {
	let next = source;
	for (const [name, value] of Object.entries(values)) {
		next = value === null ? removeAttribute(next, path, name) : setAttribute(next, path, name, value);
	}
	return next;
}

export function setText(source: string, path: Path, plainText: string): string {
	const text = escapeElementText(plainText);
	const node = mustFind(parse(source), path);
	if (node.selfClosing) return splice(source, selfClosingTagEnd(source, node), node.end, `>${text}</${node.tag}>`);
	const texts = node.children.filter((child) => child.type === "text");
	if (node.children.length > 0 && texts.length === node.children.length) {
		return splice(source, texts[0].start, texts[texts.length - 1].end, text);
	}
	if (node.children.length === 0) {
		return splice(source, node.openTagClose + 1, node.closeStart, text);
	}
	throw new Error(`<${node.tag}> has element children; edit its text children instead`);
}

export function removeNode(source: string, path: Path): string {
	const node = mustFind(parse(source), path);
	if (ownsLines(source, node)) {
		const start = lineStart(source, node.start);
		const end = Math.min(lineEnd(source, node.end) + 1, source.length);
		return splice(source, start, end, "");
	}
	return splice(source, node.start, node.end, "");
}

/** Text of the node, with its first line indent removed from every line. */
function nodeText(source: string, node: ElementNode): string {
	const indent = indentAt(source, node.start);
	const text = source.slice(node.start, node.end);
	return text
		.split("\n")
		.map((line, index) => (index > 0 && line.startsWith(indent) ? line.slice(indent.length) : line))
		.join("\n");
}

function reindent(text: string, indent: string): string {
	return text
		.split("\n")
		.map((line) => (line.trim() === "" ? line : indent + line))
		.join("\n");
}

/**
 * Inserts `text` (an element, unindented) as child `index` of `parent`.
 * `parent` null means the document root. Returns the new source and the inserted path.
 */
export function insertNode(
	source: string,
	parent: Path | null,
	index: number,
	text: string,
): { source: string; path: Path } {
	const designTree = parse(source);
	const unit = indentUnit(source);
	const siblings = parent === null ? elements(designTree.children) : elements(mustFind(designTree, parent).children);
	const clamped = Math.max(0, Math.min(index, siblings.length));
	const path = childPath(parent, clamped);

	if (clamped < siblings.length) {
		const before = siblings[clamped];
		const indent = indentAt(source, before.start);
		const at = lineStart(source, before.start);
		return { source: splice(source, at, at, `${reindent(text, indent)}\n`), path };
	}
	if (parent === null) {
		const trimmed = source.replace(/\s*$/, "");
		const gap = trimmed ? "\n\n" : "";
		return { source: `${trimmed}${gap}${text}\n`, path };
	}
	const node = mustFind(designTree, parent);
	const indent = indentAt(source, node.start) + unit;
	if (node.selfClosing) {
		const outer = indentAt(source, node.start);
		const body = `>\n${reindent(text, indent)}\n${outer}</${node.tag}>`;
		return { source: splice(source, selfClosingTagEnd(source, node), node.end, body), path };
	}
	const closeLineStart = lineStart(source, node.closeStart);
	const closeOnOwnLine = source.slice(closeLineStart, node.closeStart).trim() === "";
	if (closeOnOwnLine) {
		return { source: splice(source, closeLineStart, closeLineStart, `${reindent(text, indent)}\n`), path };
	}
	const outer = indentAt(source, node.start);
	return {
		source: splice(source, node.closeStart, node.closeStart, `\n${reindent(text, indent)}\n${outer}`),
		path,
	};
}

/** Moves the node at `from` to child `index` of `toParent` (index counted before the move). */
export function moveNode(source: string, from: Path, toParent: Path | null, index: number): { source: string; path: Path } {
	const designTree = parse(source);
	const node = mustFind(designTree, from);
	const fromParent = parentPath(from);
	const fromIndex = childIndex(from);
	if (toParent !== null && isWithin(toParent, from)) {
		throw new Error("cannot move an element into itself");
	}
	const text = nodeText(source, node);
	const removed = removeNode(source, from);
	const targetIndex = fromParent === toParent && fromIndex < index ? index - 1 : index;
	const target = toParent === null ? null : pathAfterRemove(toParent, from);
	return insertNode(removed, target, targetIndex, text);
}

/** The path of `path` after the element at `removed` is taken out of the document. */
function pathAfterRemove(path: Path, removed: Path): Path {
	const from = removed.split(".");
	const parts = path.split(".");
	const depth = from.length - 1;
	const sameParent = from.slice(0, depth).every((part, index) => parts[index] === part);
	if (parts.length > depth && sameParent && Number(parts[depth]) > Number(from[depth])) {
		parts[depth] = String(Number(parts[depth]) - 1);
	}
	return parts.join(".");
}

export function duplicateNode(source: string, path: Path): { source: string; path: Path } {
	const designTree = parse(source);
	const node = mustFind(designTree, path);
	let text = nodeText(source, node);
	if (node.tag === "Frame" || node.tag === "Section") {
		const taken = new Set([...source.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]));
		text = uniqueIds(text, taken);
		const x = node.attributes.find((attribute) => attribute.name === "x");
		const widthAttribute = node.attributes.find((attribute) => attribute.name === "w");
		if (node.tag === "Frame" && typeof x?.value === "number" && typeof widthAttribute?.value === "number") {
			text = text.replace(/\bx=\{-?[\d.]+\}/, `x={${x.value + widthAttribute.value + 80}}`);
		}
	}
	const parent = parentPath(path);
	const index = childIndex(path) + 1;
	return insertNode(source, parent, index, text);
}

/** Changes the component of an instance. The props of the old component go; the children and `keptAttributes` stay. */
export function swapComponent(source: string, path: Path, component: string, keptAttributes: string[]): string {
	const node = mustFind(parse(source), path);
	const props = node.attributes.filter((attribute) => !keptAttributes.includes(attribute.name));
	const withoutProps = props.reduce((text, attribute) => removeAttribute(text, path, attribute.name), source);
	return setTag(withoutProps, path, component);
}

export function setTag(source: string, path: Path, tag: string): string {
	const node = mustFind(parse(source), path);
	const closed = node.selfClosing ? source : splice(source, node.closeStart + 2, node.closeStart + 2 + node.tag.length, tag);
	return splice(closed, node.start + 1, node.start + 1 + node.tag.length, tag);
}

// ── Classes ─────────────────────────────────────────────────────

export function nodeClasses(node: ElementNode): string[] {
	const value = node.attributes.find((attribute) => attribute.name === "class")?.value;
	return typeof value === "string" ? value.split(/\s+/).filter(Boolean) : [];
}

export function setClasses(source: string, path: Path, classes: string[]): string {
	return classes.length === 0 ? removeAttribute(source, path, "class") : setAttribute(source, path, "class", classes.join(" "));
}

// ── Source, replace, group, ungroup ─────────────────────────────

/** The source of an element with its first-line indent removed from every line. */
export function nodeSource(source: string, path: Path): string {
	return nodeText(source, mustFind(parse(source), path));
}

/** Replaces an element with `text` (unindented), keeping the element's indent. */
export function replaceNode(source: string, path: Path, text: string): string {
	const node = mustFind(parse(source), path);
	const indent = indentAt(source, node.start);
	const body = reindent(text, indent).slice(indent.length);
	return splice(source, node.start, node.end, body);
}

/** Sorts paths so that later siblings and deeper nodes come first: safe order for removals. */
export function removalOrder(paths: Path[]): Path[] {
	const indices = (path: Path) => path.split(".").map(Number);
	return [...paths].sort((first, second) => {
		const aIndices = indices(first);
		const bIndices = indices(second);
		for (let index = 0; index < Math.max(aIndices.length, bIndices.length); index++) {
			if (aIndices[index] === undefined) return 1;
			if (bIndices[index] === undefined) return -1;
			if (aIndices[index] !== bIndices[index]) return bIndices[index] - aIndices[index];
		}
		return 0;
	});
}

/** Wraps sibling elements in a new element. `open` is the open tag, for example `<div class="flex">`. */
export function wrapNodes(source: string, paths: Path[], open: string): { source: string; path: Path } {
	if (paths.length === 0) throw new Error("nothing to wrap");
	const parent = parentPath(paths[0]);
	if (paths.some((path) => parentPath(path) !== parent)) throw new Error("select siblings to group them");
	const sorted = removalOrder(paths).reverse();
	const texts = sorted.map((sortedPath) => nodeSource(source, sortedPath));
	const first = childIndex(sorted[0]);
	let next = source;
	for (const removedPath of removalOrder(paths)) next = removeNode(next, removedPath);
	const tag = /^<([\w.-]+)/.exec(open)?.[1] ?? "div";
	const body = texts.map((text) => reindent(text, indentUnit(source))).join("\n");
	return insertNode(next, parent, first, `${open}\n${body}\n</${tag}>`);
}

/** Replaces an element with its children. */
export function unwrapNode(source: string, path: Path): { source: string; path: Path } {
	const designTree = parse(source);
	const node = mustFind(designTree, path);
	if (node.children.some((child) => child.type === "text")) throw new Error(`<${node.tag}> has its own text; move the text into a layer first`);
	const children = elements(node.children);
	if (children.length === 0) return { source: removeNode(source, path), path: parentPath(path) ?? "0" };
	const texts = children.map((child) => nodeText(source, child));
	const parent = parentPath(path);
	const index = childIndex(path);
	let next = removeNode(source, path);
	for (let textIndex = texts.length - 1; textIndex >= 0; textIndex--) next = insertNode(next, parent, index, texts[textIndex]).source;
	return { source: next, path: childPath(parent, index) };
}

/** Renames `id="x"` of pasted frames that already exist in the page. */
export function uniqueIds(text: string, taken: Set<string>): string {
	return text.replace(/(<(?:Frame|Section)\b[^>]*\bid=")([^"]+)(")/g, (all, before: string, id: string, after: string) => {
		if (!taken.has(id)) {
			taken.add(id);
			return all;
		}
		const base = id.replace(/-\d+$/, "");
		let suffix = 2;
		while (taken.has(`${base}-${suffix}`)) suffix++;
		taken.add(`${base}-${suffix}`);
		return `${before}${base}-${suffix}${after}`;
	});
}

/** Inserts one or more elements given as text. Returns the paths of the inserted elements. */
export function insertMany(source: string, parent: Path | null, index: number, text: string): { source: string; paths: Path[] } {
	const count = elements(parse(text).children).length;
	const { source: next, path } = insertNode(source, parent, index, text.trim());
	const first = childIndex(path);
	return { source: next, paths: Array.from({ length: count }, (_, index) => childPath(parent, first + index)) };
}

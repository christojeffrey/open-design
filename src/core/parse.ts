/**
 * Parser for `.design.jsx` files: JSX markup with no JavaScript.
 * Every node keeps its offsets in the text, so an edit splices only the text it changes.
 */

export type AttributeValue = string | number | true;

type Attribute = {
	name: string;
	value: AttributeValue;
	start: number;
	/** Offset after the value (or after the name for a bare attribute). */
	end: number;
};

export type ElementNode = {
	type: "element";
	tag: string;
	attributes: Attribute[];
	children: Node[];
	start: number;
	end: number;
	/** Offset of `>` or `/>` that ends the open tag. */
	openTagClose: number;
	/** Offset of `</` of the close tag; equals `end` for a self-closing tag. */
	closeStart: number;
	selfClosing: boolean;
	line: number;
	endLine: number;
};

/** `value` is trimmed. As in JSX, a space beside a tag on the same line counts, and a line break with its indentation does not. */
type TextNode = { type: "text"; value: string; hasSpaceBefore: boolean; hasSpaceAfter: boolean; start: number; end: number };
type CommentNode = { type: "comment"; start: number; end: number };
export type Node = ElementNode | TextNode | CommentNode;

export type DesignTree = { children: Node[] };

/** A path is the list of element indices from the document root, written "0.2.1". */
export type Path = string;

export type InsertTarget = { parent: Path | null; index: number };

/** The parent of a top-level element. */
export const DOCUMENT_ROOT = null;

export const COMPONENT_NAME_PATTERN = /^[A-Z][A-Za-z0-9]*$/;

export class ParseError extends Error {
	constructor(
		message: string,
		readonly line: number,
		readonly column: number,
	) {
		super(`${line}:${column} ${message}`);
	}
}

export function parse(text: string): DesignTree {
	let position = 0;
	const lineAt = lineFinder(text);

	const fail = (message: string, offset = position): never => {
		const line = lineAt(offset);
		const column = offset - text.lastIndexOf("\n", offset - 1);
		throw new ParseError(message, line, column);
	};

	const skipSpace = () => {
		while (position < text.length && /\s/.test(text[position])) position++;
	};

	const readName = (): string => {
		const nameWindow = text.slice(position, position + 200);
		const match = /^[A-Za-z_][\w.:-]*/.exec(nameWindow);
		if (!match) return fail("expected a name");
		position += match[0].length;
		return match[0];
	};

	const readComment = (): CommentNode => {
		const start = position;
		const close = text.indexOf("*/}", position);
		if (close < 0) fail("comment {/* has no */}");
		position = close + 3;
		return { type: "comment", start, end: position };
	};

	const readAttributeValue = (): AttributeValue => {
		const quote = text[position];
		if (quote === '"' || quote === "'") {
			const close = text.indexOf(quote, position + 1);
			if (close < 0) fail("string has no closing quote");
			const value = text.slice(position + 1, close);
			position = close + 1;
			return value;
		}
		if (quote === "{") {
			const close = text.indexOf("}", position);
			if (close < 0) fail("{ has no closing }");
			const braceText = text.slice(position + 1, close).trim();
			if (!/^-?\d+(\.\d+)?$/.test(braceText)) {
				fail(`only numbers are allowed in {…}; write "${braceText}" as a string`);
			}
			position = close + 1;
			return Number(braceText);
		}
		return fail('expected "string" or {number}');
	};

	const readElement = (): ElementNode => {
		const start = position;
		position += "<".length;
		const tag = readName();
		const attributes: Attribute[] = [];
		for (;;) {
			skipSpace();
			if (position >= text.length) fail(`<${tag}> has no >`, start);
			if (text.startsWith("/>", position)) {
				const openTagClose = position;
				position += 2;
				const line = lineAt(start);
				const endLine = lineAt(position);
				return { type: "element", tag, attributes, children: [], start, end: position, openTagClose, closeStart: position, selfClosing: true, line, endLine };
			}
			if (text[position] === ">") break;
			if (text.startsWith("{/*", position)) {
				readComment();
				continue;
			}
			const attributeStart = position;
			const name = readName();
			let value: AttributeValue = true;
			let attributeEnd = position;
			skipSpace();
			if (text[position] === "=") {
				position++;
				skipSpace();
				value = readAttributeValue();
				attributeEnd = position;
			}
			if (attributes.some((attribute) => attribute.name === name)) fail(`attribute ${name} is set twice`, attributeStart);
			attributes.push({ name, value, start: attributeStart, end: attributeEnd });
		}
		const openTagClose = position;
		position += ">".length;
		const children = readChildren(tag);
		const closeStart = position;
		position += "</".length;
		const closeName = readName();
		if (closeName !== tag) {
			const openLine = lineAt(start);
			fail(`</${closeName}> closes <${tag}> of line ${openLine}`, closeStart);
		}
		skipSpace();
		if (text[position] !== ">") fail(`</${tag} has no >`);
		position++;
		const line = lineAt(start);
		const endLine = lineAt(position);
		return { type: "element", tag, attributes, children, start, end: position, openTagClose, closeStart, selfClosing: false, line, endLine };
	};

	const readChildren = (parentTag: string | null): Node[] => {
		const children: Node[] = [];
		while (position < text.length) {
			if (text.startsWith("</", position)) {
				if (parentTag === null) fail("close tag with no open tag");
				return children;
			}
			if (text.startsWith("{/*", position)) {
				const comment = readComment();
				children.push(comment);
				continue;
			}
			if (text[position] === "<") {
				const element = readElement();
				children.push(element);
				continue;
			}
			if (text[position] === "{") fail("only {/* comments */} are allowed between tags; write text as plain text");
			const start = position;
			while (position < text.length && text[position] !== "<" && text[position] !== "{") position++;
			const raw = text.slice(start, position);
			const value = raw.replace(/\s*\n\s*/g, " ").trim();
			if (value) {
				const leadingSpaceLength = raw.length - raw.trimStart().length;
				const trailingSpaceLength = raw.length - raw.trimEnd().length;
				const leadingSpace = raw.slice(0, leadingSpaceLength);
				const trailingSpace = raw.slice(raw.length - trailingSpaceLength);
				const hasSpaceBefore = leadingSpace !== "" && !leadingSpace.includes("\n");
				const hasSpaceAfter = trailingSpace !== "" && !trailingSpace.includes("\n");
				children.push({ type: "text", value, hasSpaceBefore, hasSpaceAfter, start: start + leadingSpaceLength, end: position - trailingSpaceLength });
			}
		}
		if (parentTag !== null) fail(`<${parentTag}> has no close tag`);
		return children;
	};

	const children = readChildren(null);
	return { children };
}

// ── Helpers on the tree ─────────────────────────────────────────

export function elements(nodes: Node[]): ElementNode[] {
	return nodes.filter((child): child is ElementNode => child.type === "element");
}

export function attributeValue(node: ElementNode, name: string): AttributeValue | undefined {
	return node.attributes.find((attribute) => attribute.name === name)?.value;
}

export function attributesExceptClass(node: ElementNode): Attribute[] {
	return node.attributes.filter((attribute) => attribute.name !== "class");
}

export function hasAttribute(node: ElementNode, name: string): boolean {
	return node.attributes.some((attribute) => attribute.name === name);
}

export function stringAttribute(node: ElementNode, name: string): string | undefined {
	const value = attributeValue(node, name);
	return value === undefined || value === true ? undefined : String(value);
}

export function numberAttribute(node: ElementNode, name: string, fallback = 0): number {
	const value = attributeValue(node, name);
	return typeof value === "number" ? value : Number(value) || fallback;
}

export function nodeAt(designTree: DesignTree, path: Path): ElementNode | undefined {
	let nodes = designTree.children;
	let node: ElementNode | undefined;
	for (const part of path.split(".")) {
		const siblings = elements(nodes);
		node = siblings[Number(part)];
		if (!node) return undefined;
		nodes = node.children;
	}
	return node;
}

export function parentPath(path: Path): Path | null {
	const index = path.lastIndexOf(".");
	return index < 0 ? null : path.slice(0, index);
}

export function childPath(parent: Path | null, index: number): Path {
	return parent === null ? String(index) : `${parent}.${index}`;
}

export function childPaths(parent: Path | null, firstIndex: number, count: number): Path[] {
	return Array.from({ length: count }, (_, offset) => childPath(parent, firstIndex + offset));
}

/** Whether `path` is `root` or a node inside it. */
export function isWithin(path: Path, root: Path): boolean {
	return path === root || path.startsWith(`${root}.`);
}

export function childIndex(path: Path): number {
	const lastDot = path.lastIndexOf(".");
	const lastPart = path.slice(lastDot + 1);
	return Number(lastPart);
}

export function walk(
	nodes: Node[],
	visit: (node: ElementNode, path: Path) => void,
	parent: Path | null = null,
): void {
	elements(nodes).forEach((node, index) => {
		const path = childPath(parent, index);
		visit(node, path);
		walk(node.children, visit, path);
	});
}

export function isComponentTag(tag: string): boolean {
	return /^[A-Z]/.test(tag);
}

export function escapeElementText(text: string): string {
	// The parser reads `<` as a tag and rejects `{` in text, so text holds them as entities.
	return text.replaceAll("<", "&lt;").replaceAll("{", "&#123;");
}

/** Plain text of an element whose children are only text. */
export function elementText(node: ElementNode): string | undefined {
	if (node.children.length === 0) return "";
	if (node.children.every((child) => child.type === "text")) {
		return node.children.map((child) => (child.type === "text" ? decodeElementText(child.value) : "")).join(" ");
	}
	return undefined;
}

function decodeElementText(text: string): string {
	return text.replaceAll("&lt;", "<").replaceAll("&#123;", "{");
}

function lineFinder(text: string): (offset: number) => number {
	const lineStarts = [0];
	for (let index = text.indexOf("\n"); index >= 0; index = text.indexOf("\n", index + 1)) lineStarts.push(index + 1);
	return (offset) => {
		let low = 0;
		let high = lineStarts.length - 1;
		while (low < high) {
			const middle = (low + high + 1) >> 1;
			if (lineStarts[middle] <= offset) low = middle;
			else high = middle - 1;
		}
		return low + 1;
	};
}

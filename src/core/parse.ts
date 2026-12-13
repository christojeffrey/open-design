/**
 * Parser for `.design.jsx` files: JSX markup with no JavaScript.
 * Every node keeps its source offsets, so an edit splices only the text it changes.
 */

export type AttributeValue = string | number | true;

export type Attribute = {
	name: string;
	value: AttributeValue;
	/** Offset of the first character of the name. */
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

export type TextNode = { type: "text"; value: string; start: number; end: number };
export type CommentNode = { type: "comment"; value: string; start: number; end: number };
export type Node = ElementNode | TextNode | CommentNode;

export type DesignTree = { source: string; children: Node[] };

export class ParseError extends Error {
	constructor(
		message: string,
		readonly line: number,
		readonly column: number,
	) {
		super(`${line}:${column} ${message}`);
	}
}

/** Gives the line of an offset in `source`, with a binary search on the line starts. */
function lineIndex(source: string): (offset: number) => number {
	const starts = [0];
	for (let index = source.indexOf("\n"); index >= 0; index = source.indexOf("\n", index + 1)) starts.push(index + 1);
	return (offset) => {
		let low = 0;
		let high = starts.length - 1;
		while (low < high) {
			const middle = (low + high + 1) >> 1;
			if (starts[middle] <= offset) low = middle;
			else high = middle - 1;
		}
		return low + 1;
	};
}

export function parse(source: string): DesignTree {
	let pos = 0;
	const lineAt = lineIndex(source);

	const fail = (message: string, at = pos): never => {
		const line = lineAt(at);
		const column = at - source.lastIndexOf("\n", at - 1);
		throw new ParseError(message, line, column);
	};

	const skipSpace = () => {
		while (pos < source.length && /\s/.test(source[pos])) pos++;
	};

	const readName = (): string => {
		const match = /^[A-Za-z_][\w.:-]*/.exec(source.slice(pos, pos + 200));
		if (!match) return fail("expected a name");
		pos += match[0].length;
		return match[0];
	};

	const readComment = (): CommentNode => {
		const start = pos;
		const close = source.indexOf("*/}", pos);
		if (close < 0) fail("comment {/* has no */}");
		pos = close + 3;
		return { type: "comment", value: source.slice(start + 3, close).trim(), start, end: pos };
	};

	const readAttributeValue = (): AttributeValue => {
		const quote = source[pos];
		if (quote === '"' || quote === "'") {
			const close = source.indexOf(quote, pos + 1);
			if (close < 0) fail("string has no closing quote");
			const value = source.slice(pos + 1, close);
			pos = close + 1;
			return value;
		}
		if (quote === "{") {
			const close = source.indexOf("}", pos);
			if (close < 0) fail("{ has no closing }");
			const inner = source.slice(pos + 1, close).trim();
			if (!/^-?\d+(\.\d+)?$/.test(inner)) {
				fail(`only numbers are allowed in {…}; write "${inner}" as a string`);
			}
			pos = close + 1;
			return Number(inner);
		}
		return fail('expected "string" or {number}');
	};

	const readElement = (): ElementNode => {
		const start = pos;
		pos++; // <
		const tag = readName();
		const attributes: Attribute[] = [];
		for (;;) {
			skipSpace();
			if (pos >= source.length) fail(`<${tag}> has no >`, start);
			if (source.startsWith("/>", pos)) {
				const openTagClose = pos;
				pos += 2;
				return {
					type: "element",
					tag,
					attributes: attributes,
					children: [],
					start,
					end: pos,
					openTagClose,
					closeStart: pos,
					selfClosing: true,
					line: lineAt(start),
					endLine: lineAt(pos),
				};
			}
			if (source[pos] === ">") break;
			if (source.startsWith("{/*", pos)) {
				readComment();
				continue;
			}
			const attributeStart = pos;
			const name = readName();
			let value: AttributeValue = true;
			skipSpace();
			if (source[pos] === "=") {
				pos++;
				skipSpace();
				value = readAttributeValue();
			}
			if (attributes.some((attribute) => attribute.name === name)) fail(`attribute ${name} is set twice`, attributeStart);
			attributes.push({ name, value, start: attributeStart, end: pos });
		}
		const openTagClose = pos;
		pos++; // >
		const children = readChildren(tag);
		const closeStart = pos;
		pos += 2; // </
		const closeName = readName();
		if (closeName !== tag) fail(`</${closeName}> closes <${tag}> of line ${lineAt(start)}`, closeStart);
		skipSpace();
		if (source[pos] !== ">") fail(`</${tag} has no >`);
		pos++;
		return {
			type: "element",
			tag,
			attributes: attributes,
			children,
			start,
			end: pos,
			openTagClose,
			closeStart,
			selfClosing: false,
			line: lineAt(start),
			endLine: lineAt(pos),
		};
	};

	const readChildren = (parentTag: string | null): Node[] => {
		const children: Node[] = [];
		while (pos < source.length) {
			if (source.startsWith("</", pos)) {
				if (parentTag === null) fail("close tag with no open tag");
				return children;
			}
			if (source.startsWith("{/*", pos)) {
				children.push(readComment());
				continue;
			}
			if (source[pos] === "<") {
				children.push(readElement());
				continue;
			}
			if (source[pos] === "{") fail("only {/* comments */} are allowed between tags; write text as plain text");
			const start = pos;
			while (pos < source.length && source[pos] !== "<" && source[pos] !== "{") pos++;
			const raw = source.slice(start, pos);
			const value = raw.replace(/\s*\n\s*/g, " ").trim();
			if (value) {
				const lead = raw.length - raw.trimStart().length;
				const trail = raw.length - raw.trimEnd().length;
				children.push({ type: "text", value, start: start + lead, end: pos - trail });
			}
		}
		if (parentTag !== null) fail(`<${parentTag}> has no close tag`);
		return children;
	};

	const children = readChildren(null);
	return { source, children };
}

// ── Helpers on the tree ─────────────────────────────────────────

export function elements(nodes: Node[]): ElementNode[] {
	return nodes.filter((child): child is ElementNode => child.type === "element");
}

export function attributeValue(node: ElementNode, name: string): AttributeValue | undefined {
	return node.attributes.find((attribute) => attribute.name === name)?.value;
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

/** A path is the list of element indices from the document root, written "0.2.1". */
export type Path = string;

export function nodeAt(designTree: DesignTree, path: Path): ElementNode | undefined {
	let nodes = designTree.children;
	let node: ElementNode | undefined;
	for (const part of path.split(".")) {
		node = elements(nodes)[Number(part)];
		if (!node) return undefined;
		nodes = node.children;
	}
	return node;
}

export function parentPath(path: Path): Path | null {
	const index = path.lastIndexOf(".");
	return index < 0 ? null : path.slice(0, index);
}

export function childPath(path: Path | null, index: number): Path {
	return path === null ? String(index) : `${path}.${index}`;
}

/** Whether `path` is `root` or a node inside it. */
export function isWithin(path: Path, root: Path): boolean {
	return path === root || path.startsWith(`${root}.`);
}

/** The place of a node among its sibling elements. */
export function childIndex(path: Path): number {
	return Number(path.slice(path.lastIndexOf(".") + 1));
}

export function walk(
	nodes: Node[],
	visit: (node: ElementNode, path: Path) => void,
	base: Path | null = null,
): void {
	elements(nodes).forEach((node, index) => {
		const path = childPath(base, index);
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

function unescapeElementText(text: string): string {
	// `&amp;` comes last, so that `&amp;lt;` stays the four characters `&lt;`.
	return text.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&#123;", "{").replaceAll("&amp;", "&");
}

/** Plain text of an element whose children are only text. */
export function elementText(node: ElementNode): string | undefined {
	if (node.children.length === 0) return "";
	if (node.children.every((child) => child.type === "text")) {
		return node.children.map((child) => (child.type === "text" ? unescapeElementText(child.value) : "")).join(" ");
	}
	return undefined;
}

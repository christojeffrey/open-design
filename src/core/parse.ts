/**
 * Parser for `.design.jsx` files: JSX markup with no JavaScript.
 * Every node keeps its source offsets, so an edit splices only the text it changes.
 */

export type AttrValue = string | number | true;

export type Attr = {
	name: string;
	value: AttrValue;
	/** Offset of the first character of the name. */
	start: number;
	/** Offset after the value (or after the name for a bare attribute). */
	end: number;
};

export type ElementNode = {
	type: "element";
	tag: string;
	attrs: Attr[];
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

export type Doc = { source: string; children: Node[] };

export class ParseError extends Error {
	constructor(
		message: string,
		readonly line: number,
		readonly column: number,
	) {
		super(`${line}:${column} ${message}`);
	}
}

export function lineOf(source: string, offset: number): number {
	let line = 1;
	for (let i = 0; i < offset && i < source.length; i++) {
		if (source.charCodeAt(i) === 10) line++;
	}
	return line;
}

export function parse(source: string): Doc {
	let pos = 0;

	const fail = (message: string, at = pos): never => {
		const line = lineOf(source, at);
		const column = at - source.lastIndexOf("\n", at - 1);
		throw new ParseError(message, line, column);
	};

	const skipSpace = () => {
		while (pos < source.length && /\s/.test(source[pos])) pos++;
	};

	const readName = (): string => {
		const match = /^[A-Za-z_][\w.:-]*/.exec(source.slice(pos, pos + 200));
		if (!match) fail("expected a name");
		pos += match![0].length;
		return match![0];
	};

	const readComment = (): CommentNode => {
		const start = pos;
		const close = source.indexOf("*/}", pos);
		if (close < 0) fail("comment {/* has no */}");
		pos = close + 3;
		return { type: "comment", value: source.slice(start + 3, close).trim(), start, end: pos };
	};

	const readAttrValue = (): AttrValue => {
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
		const attrs: Attr[] = [];
		for (;;) {
			skipSpace();
			if (pos >= source.length) fail(`<${tag}> has no >`, start);
			if (source.startsWith("/>", pos)) {
				const openTagClose = pos;
				pos += 2;
				return {
					type: "element",
					tag,
					attrs,
					children: [],
					start,
					end: pos,
					openTagClose,
					closeStart: pos,
					selfClosing: true,
					line: lineOf(source, start),
					endLine: lineOf(source, pos),
				};
			}
			if (source[pos] === ">") break;
			if (source.startsWith("{/*", pos)) {
				readComment();
				continue;
			}
			const attrStart = pos;
			const name = readName();
			let value: AttrValue = true;
			skipSpace();
			if (source[pos] === "=") {
				pos++;
				skipSpace();
				value = readAttrValue();
			}
			if (attrs.some((a) => a.name === name)) fail(`attribute ${name} is set twice`, attrStart);
			attrs.push({ name, value, start: attrStart, end: pos });
		}
		const openTagClose = pos;
		pos++; // >
		const children = readChildren(tag);
		const closeStart = pos;
		pos += 2; // </
		const closeName = readName();
		if (closeName !== tag) fail(`</${closeName}> closes <${tag}> of line ${lineOf(source, start)}`, closeStart);
		skipSpace();
		if (source[pos] !== ">") fail(`</${tag} has no >`);
		pos++;
		return {
			type: "element",
			tag,
			attrs,
			children,
			start,
			end: pos,
			openTagClose,
			closeStart,
			selfClosing: false,
			line: lineOf(source, start),
			endLine: lineOf(source, pos),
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
	return nodes.filter((n): n is ElementNode => n.type === "element");
}

export function attr(node: ElementNode, name: string): AttrValue | undefined {
	return node.attrs.find((a) => a.name === name)?.value;
}

export function attrString(node: ElementNode, name: string): string | undefined {
	const value = attr(node, name);
	return value === undefined || value === true ? undefined : String(value);
}

export function attrNumber(node: ElementNode, name: string, fallback = 0): number {
	const value = attr(node, name);
	return typeof value === "number" ? value : Number(value) || fallback;
}

/** A path is the list of element indices from the document root, written "0.2.1". */
export type Path = string;

export function nodeAt(doc: Doc, path: Path): ElementNode | undefined {
	let nodes = doc.children;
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

export const STRUCTURE_TAGS = new Set(["Component", "Prop", "Variant", "Slot", "Text", "Section", "Frame", "Icon"]);

/** Plain text of an element whose children are only text. */
export function textOf(node: ElementNode): string | undefined {
	if (node.children.length === 0) return "";
	if (node.children.every((c) => c.type === "text")) {
		return node.children.map((c) => (c.type === "text" ? c.value : "")).join(" ");
	}
	return undefined;
}

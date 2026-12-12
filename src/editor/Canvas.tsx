import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { write } from "../core/classes";
import { classesOf, duplicateNode, moveNode, setAttr, setAttrs, setClasses, setText } from "../core/edit";
import { type Path, attrString, elements, isComponentTag, nodeAt, parentPath, textOf } from "../core/parse";
import { SYSTEM_PAGE } from "../core/tokens";
import { TEMPLATES, addFrame, addSection, canHaveChildren, fitView, insertComponent, insertMarkup, isPositioned, positionOf, setTool } from "./actions";
import { type Rect, elementFor, hitNode, setBoxes, worldRect } from "./boxes";
import { FrameView } from "./FrameView";
import { type Item, layoutPage } from "./layout";
import { canvasMenu } from "./Menus";
import { Rulers } from "./Rulers";
import { currentPage, edit, getState, select, selectMany, setState, toast, toggleSelect, undo, useStore } from "./store";
import { eventElement, isTyping } from "./ui";
import { CommentLayer, startCommentAt } from "./Comments";

type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
type Start = { path: Path; x: number; y: number };

type Drag =
	| { kind: "pan"; sx: number; sy: number; vx: number; vy: number }
	| { kind: "marquee"; wx: number; wy: number; sx: number; sy: number; base: Path[] }
	| { kind: "move"; starts: Start[]; rect: Rect; sx: number; sy: number; moved: boolean; duplicate: boolean }
	| { kind: "reorder"; path: Path; sx: number; sy: number; active: boolean }
	| { kind: "resize"; path: Path; edge: Edge; sx: number; sy: number; rect: Rect; frame: boolean; origin: { x: number; y: number } }
	| { kind: "create"; wx: number; wy: number; sx: number; sy: number; moved: boolean };

type Guide = { axis: "x" | "y"; at: number; from: number; to: number };
type Drop = { parent: Path; index: number; line: Rect } | null;
type Measure = { x1: number; y1: number; x2: number; y2: number; label: number };

const MIN_DRAG = 3;
const SNAP_PX = 6;
const EDGES: Edge[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

/** The ancestors of `path` inside `root`, from the child of `root` down to `path`. */
function chainOf(path: Path, root: Path): Path[] {
	if (path === root) return [root];
	const parts = path.split(".");
	const depth = root.split(".").length;
	const chain: Path[] = [];
	for (let i = depth + 1; i <= parts.length; i++) chain.push(parts.slice(0, i).join("."));
	return chain;
}

/** Figma's click rule: a click picks the child of the frame, or a sibling of the selection; ⌘ picks the deepest layer. */
function pickPath(hit: Path, root: Path, deep: boolean): Path {
	if (deep || hit === root) return hit;
	const chain = chainOf(hit, root);
	const { selection } = getState();
	if (selection && selection !== root) {
		const sameLevel = chain.find((p) => parentPath(p) === parentPath(selection));
		if (sameLevel) return sameLevel;
	}
	return chain[0];
}

/** One level deeper than the selection, toward the hit layer. */
function deeperPath(hit: Path, root: Path): Path | null {
	const { selection } = getState();
	if (!selection) return null;
	const chain = chainOf(hit, root);
	if (selection === root) return chain[0] ?? null;
	return chain.find((p) => parentPath(p) === selection) ?? null;
}

function measureLines(a: Rect, b: Rect): Measure[] {
	const contains = (o: Rect, i: Rect) => i.x >= o.x && i.y >= o.y && i.x + i.w <= o.x + o.w && i.y + i.h <= o.y + o.h;
	if (contains(b, a) || contains(a, b)) {
		const [inner, outer] = contains(b, a) ? [a, b] : [b, a];
		const cy = inner.y + inner.h / 2;
		const cx = inner.x + inner.w / 2;
		return [
			{ x1: outer.x, y1: cy, x2: inner.x, y2: cy, label: inner.x - outer.x },
			{ x1: inner.x + inner.w, y1: cy, x2: outer.x + outer.w, y2: cy, label: outer.x + outer.w - inner.x - inner.w },
			{ x1: cx, y1: outer.y, x2: cx, y2: inner.y, label: inner.y - outer.y },
			{ x1: cx, y1: inner.y + inner.h, x2: cx, y2: outer.y + outer.h, label: outer.y + outer.h - inner.y - inner.h },
		].filter((l) => l.label > 0.5);
	}
	const lines: Measure[] = [];
	const top = Math.max(a.y, b.y);
	const bottom = Math.min(a.y + a.h, b.y + b.h);
	const cy = top < bottom ? (top + bottom) / 2 : a.y + a.h / 2;
	if (a.x + a.w <= b.x) lines.push({ x1: a.x + a.w, y1: cy, x2: b.x, y2: cy, label: b.x - a.x - a.w });
	else if (b.x + b.w <= a.x) lines.push({ x1: b.x + b.w, y1: cy, x2: a.x, y2: cy, label: a.x - b.x - b.w });
	const left = Math.max(a.x, b.x);
	const right = Math.min(a.x + a.w, b.x + b.w);
	const cx = left < right ? (left + right) / 2 : a.x + a.w / 2;
	if (a.y + a.h <= b.y) lines.push({ x1: cx, y1: a.y + a.h, x2: cx, y2: b.y, label: b.y - a.y - a.h });
	else if (b.y + b.h <= a.y) lines.push({ x1: cx, y1: b.y + b.h, x2: cx, y2: a.y, label: a.y - b.y - b.h });
	return lines;
}

/** The layout grid of a frame: `grid="columns:12 gutter:24 margin:80"`. */
export function parseGrid(value: string | undefined): { columns: number; gutter: number; margin: number } | null {
	if (!value) return null;
	const get = (key: string, fallback: number) => Number(new RegExp(`${key}:(\\d+)`).exec(value)?.[1] ?? fallback);
	return { columns: Math.max(1, get("columns", 12)), gutter: get("gutter", 24), margin: get("margin", 0) };
}

function unionRect(rects: Rect[]): Rect | null {
	if (rects.length === 0) return null;
	const x1 = Math.min(...rects.map((r) => r.x));
	const y1 = Math.min(...rects.map((r) => r.y));
	return { x: x1, y: y1, w: Math.max(...rects.map((r) => r.x + r.w)) - x1, h: Math.max(...rects.map((r) => r.y + r.h)) - y1 };
}

export function Canvas() {
	const page = useStore(currentPage);
	const project = useStore((s) => s.project);
	const cssVersion = useStore((s) => s.cssVersion);
	const selection = useStore((s) => s.selection);
	const selected = useStore((s) => s.selected);
	const hover = useStore((s) => s.hover);
	const view = useStore((s) => s.views[s.page]);
	const layoutVersion = useStore((s) => s.layoutVersion);
	const pageName = useStore((s) => s.page);
	const tool = useStore((s) => s.tool);
	const prefs = useStore((s) => s.prefs);
	const editingText = useStore((s) => s.editingText);

	const canvasRef = useRef<HTMLDivElement>(null);
	const [size, setSize] = useState({ w: 0, h: 0 });
	const [sizes, setSizes] = useState(new Map<string, { w: number; h: number }>());
	const [drag, setDrag] = useState<Drag | null>(null);
	const [offset, setOffset] = useState<{ paths: Path[]; dx: number; dy: number } | null>(null);
	const [resize, setResize] = useState<{ path: Path; rect: Rect } | null>(null);
	const [marquee, setMarquee] = useState<Rect | null>(null);
	const [createRect, setCreateRect] = useState<Rect | null>(null);
	const [guides, setGuides] = useState<Guide[]>([]);
	const [drop, setDrop] = useState<Drop>(null);
	/** The inline editor. `fresh` marks text that a tool just placed: its edit joins the insert in one undo step. */
	const [editing, setEditing] = useState<{ path: Path; value: string; attr: "text" | "name"; fresh?: boolean } | null>(null);
	const [space, setSpace] = useState(false);
	const [alt, setAlt] = useState(false);

	const { items, sections } = useMemo(() => layoutPage(page, project, sizes), [page, project, sizes]);

	const moved = (root: string) => (offset?.paths.some((p) => root === p || root.startsWith(`${p}.`)) ? offset : null);
	setBoxes(
		items.map((i) => {
			const o = moved(i.root);
			return { root: i.root, members: i.members, x: i.x + (o?.dx ?? 0), y: i.y + (o?.dy ?? 0), w: i.w, h: i.h };
		}),
	);

	useEffect(() => {
		const el = canvasRef.current;
		if (!el) return;
		const observer = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
		observer.observe(el);
		return () => observer.disconnect();
	}, []);

	// Fit the page when it is first shown, and again on a resize until the user moves the view.
	const autoFit = useRef(new Set<string>());
	useEffect(() => {
		if (items.length === 0 || size.w === 0) return;
		if (!getState().views[pageName]) autoFit.current.add(pageName);
		if (autoFit.current.has(pageName)) fitView();
	}, [items.length > 0, pageName, size.w, size.h]);

	const v = view ?? { x: 0, y: 0, zoom: 0.25 };

	const toWorld = useCallback(
		(clientX: number, clientY: number) => {
			const r = canvasRef.current!.getBoundingClientRect();
			return { x: (clientX - r.left - v.x) / v.zoom, y: (clientY - r.top - v.y) / v.zoom };
		},
		[v.x, v.y, v.zoom],
	);

	const setView = (next: { x: number; y: number; zoom: number }) => {
		const s = getState();
		autoFit.current.delete(s.page);
		setState({ views: { ...s.views, [s.page]: next } });
	};

	// Wheel: pan; pinch or ⌘/Ctrl + wheel: zoom at the pointer; Shift + wheel: pan sideways.
	useEffect(() => {
		const el = canvasRef.current;
		if (!el) return;
		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			const s = getState();
			const cur = s.views[s.page] ?? v;
			if (event.ctrlKey || event.metaKey) {
				const r = el.getBoundingClientRect();
				const px = event.clientX - r.left;
				const py = event.clientY - r.top;
				const zoom = Math.min(64, Math.max(0.02, cur.zoom * Math.exp(-event.deltaY * 0.01)));
				const k = zoom / cur.zoom;
				setView({ zoom, x: px - (px - cur.x) * k, y: py - (py - cur.y) * k });
			} else if (event.shiftKey && event.deltaX === 0) {
				setView({ ...cur, x: cur.x - event.deltaY });
			} else {
				setView({ ...cur, x: cur.x - event.deltaX, y: cur.y - event.deltaY });
			}
		};
		el.addEventListener("wheel", onWheel, { passive: false });
		return () => el.removeEventListener("wheel", onWheel);
	});

	useEffect(() => {
		const down = (e: KeyboardEvent) => {
			if (e.code === "Space" && !isTyping()) {
				setSpace(true);
				e.preventDefault();
			}
			if (e.key === "Alt") setAlt(true);
		};
		const up = (e: KeyboardEvent) => {
			if (e.code === "Space") setSpace(false);
			if (e.key === "Alt") setAlt(false);
		};
		const blur = () => {
			setSpace(false);
			setAlt(false);
		};
		window.addEventListener("keydown", down);
		window.addEventListener("keyup", up);
		window.addEventListener("blur", blur);
		return () => {
			window.removeEventListener("keydown", down);
			window.removeEventListener("keyup", up);
			window.removeEventListener("blur", blur);
		};
	}, []);

	const nodeOf = (path: Path | null) => (page?.doc && path ? nodeAt(page.doc, path) : undefined);
	const itemOf = (path: Path): Item | undefined => items.find((i) => i.root === path);

	// Start inline text editing for a layer that a tool just made.
	useEffect(() => {
		if (!editingText) return;
		const node = nodeOf(editingText);
		const text = node ? textOf(node) : undefined;
		if (text !== undefined && worldRect(editingText)) {
			setEditing({ path: editingText, value: text, attr: "text", fresh: true });
			setState({ editingText: null });
		}
	}, [editingText, layoutVersion]);

	// ── Snapping ────────────────────────────────────────────────
	const snapTargets = (moving: Path[]): Rect[] => {
		const related = (root: string) => moving.some((p) => root === p || root.startsWith(`${p}.`) || p.startsWith(`${root}.`));
		return [...items.filter((i) => !related(i.root)), ...sections.filter((s) => !related(s.path))];
	};

	/** Snaps the given x and y lines of a rectangle to the edges and centers of the targets. */
	const snapRect = (rect: Rect, targets: Rect[], lines: { x: number[]; y: number[] }): { dx: number; dy: number; guides: Guide[] } => {
		if (!prefs.snap) return { dx: 0, dy: 0, guides: [] };
		const limit = SNAP_PX / v.zoom;
		let bx = limit + 1;
		let by = limit + 1;
		for (const t of targets) {
			for (const a of lines.x) for (const b of [t.x, t.x + t.w / 2, t.x + t.w]) if (Math.abs(b - a) < Math.abs(bx)) bx = b - a;
			for (const a of lines.y) for (const b of [t.y, t.y + t.h / 2, t.y + t.h]) if (Math.abs(b - a) < Math.abs(by)) by = b - a;
		}
		const dx = Math.abs(bx) <= limit ? bx : 0;
		const dy = Math.abs(by) <= limit ? by : 0;
		const snapped = { x: rect.x + dx, y: rect.y + dy, w: rect.w, h: rect.h };
		const xs = lines.x.map((a) => a + dx);
		const ys = lines.y.map((a) => a + dy);
		const out: Guide[] = [];
		for (const t of targets) {
			for (const c of [t.x, t.x + t.w / 2, t.x + t.w]) {
				if (dx !== 0 || Math.abs(bx) <= limit) {
					if (xs.some((a) => Math.abs(a - c) < 0.5)) out.push({ axis: "x", at: c, from: Math.min(snapped.y, t.y), to: Math.max(snapped.y + snapped.h, t.y + t.h) });
				}
			}
			for (const c of [t.y, t.y + t.h / 2, t.y + t.h]) {
				if (dy !== 0 || Math.abs(by) <= limit) {
					if (ys.some((a) => Math.abs(a - c) < 0.5)) out.push({ axis: "y", at: c, from: Math.min(snapped.x, t.x), to: Math.max(snapped.x + snapped.w, t.x + t.w) });
				}
			}
		}
		return { dx, dy, guides: out };
	};

	// ── Hit helpers ─────────────────────────────────────────────
	const sectionAt = (wx: number, wy: number) => [...sections].reverse().find((s) => wx >= s.x && wy >= s.y && wx < s.x + s.w && wy < s.y + s.h);

	/** The container under a point that takes new layers, with the index at its end. */
	const containerAt = (wx: number, wy: number): { parent: Path; index: number } | null => {
		const hit = hitNode(wx, wy);
		if (!hit || itemOf(hit.box.root)?.kind !== "frame") return null;
		for (let p: Path | null = hit.path; p !== null; p = parentPath(p)) {
			const node = nodeOf(p);
			if (node && canHaveChildren(node) && node.tag !== "Section") return { parent: p, index: indexAt(p, wx, wy).index };
		}
		return null;
	};

	/** The child index of `parent` that a point falls before, along the parent's flow direction. */
	const indexAt = (parent: Path, wx: number, wy: number): { index: number; row: boolean; rects: (Rect | null)[] } => {
		const parentNode = page?.doc ? nodeAt(page.doc, parent) : null;
		const parentEl = elementFor(parent);
		const win = parentEl?.ownerDocument.defaultView;
		const style = parentEl && win ? win.getComputedStyle(parentEl) : null;
		const row = style ? style.display.includes("flex") && style.flexDirection.startsWith("row") : false;
		const rects = parentNode ? elements(parentNode.children).map((_, i) => worldRect(`${parent}.${i}`)) : [];
		const index = rects.findIndex((r) => r !== null && (row ? wx < r.x + r.w / 2 : wy < r.y + r.h / 2));
		return { index: index === -1 ? rects.length : index, row, rects };
	};

	/** Where an element dragged to this point goes among its siblings. */
	const dropTarget = (path: Path, wx: number, wy: number): Drop => {
		const parent = parentPath(path);
		if (!parent) return null;
		const { index, row, rects } = indexAt(parent, wx, wy);
		const ref = rects[Math.min(index, rects.length - 1)];
		if (!ref) return null;
		const before = index < rects.length;
		const thick = 2 / v.zoom;
		const line: Rect = row
			? { x: before ? ref.x - thick / 2 : ref.x + ref.w - thick / 2, y: ref.y, w: thick, h: ref.h }
			: { x: ref.x, y: before ? ref.y - thick / 2 : ref.y + ref.h - thick / 2, w: ref.w, h: thick };
		return { parent, index, line };
	};

	const startMove = (event: React.PointerEvent, paths: Path[]) => {
		const positioned = paths.filter((p) => isPositioned(nodeOf(p)));
		const rect = unionRect(positioned.map((p) => sections.find((s) => s.path === p) ?? worldRect(p)).filter((r): r is Rect => !!r));
		if (!rect) return;
		const starts = positioned.map((p) => ({ path: p, ...positionOf(p, nodeOf(p)!) }));
		setDrag({ kind: "move", starts, rect, sx: event.clientX, sy: event.clientY, moved: false, duplicate: event.altKey });
	};

	const clickSelect = (event: React.PointerEvent | React.MouseEvent, path: Path): Path[] => {
		if (event.shiftKey) toggleSelect(path);
		else if (!getState().selected.includes(path)) select(path);
		else setState({ selection: path, selected: getState().selected });
		return getState().selected;
	};

	const hoverPathAt = (event: React.MouseEvent, wx: number, wy: number): Path | null => {
		const label = eventElement(event.target)?.closest("[data-label]")?.getAttribute("data-label");
		if (label) return label;
		const hit = hitNode(wx, wy);
		if (hit) return itemOf(hit.box.root)?.kind === "board" ? hit.path : pickPath(hit.path, hit.box.root, event.metaKey || event.ctrlKey);
		return sectionAt(wx, wy)?.path ?? null;
	};

	const onPointerDown = (event: React.PointerEvent) => {
		if (editing || event.button === 2) return;
		const target = eventElement(event.target);
		if (!target || target.closest(".inline-edit")) return;
		canvasRef.current?.setPointerCapture(event.pointerId);
		setState({ menu: null });
		const w = toWorld(event.clientX, event.clientY);
		if (event.button === 1 || space || tool === "hand") {
			setDrag({ kind: "pan", sx: event.clientX, sy: event.clientY, vx: v.x, vy: v.y });
			return;
		}
		if (tool === "comment") {
			startCommentAt(w, items);
			return;
		}
		if (tool !== "move") {
			setDrag({ kind: "create", wx: w.x, wy: w.y, sx: event.clientX, sy: event.clientY, moved: false });
			return;
		}
		const handleName = target.closest("[data-handle]")?.getAttribute("data-handle");
		const handle = EDGES.find((edge) => edge === handleName);
		const node = nodeOf(selection);
		if (handle && selection && node) {
			const rect = worldRect(selection);
			if (rect) {
				setDrag({ kind: "resize", path: selection, edge: handle, sx: event.clientX, sy: event.clientY, rect, frame: node.tag === "Frame", origin: positionOf(selection, node) });
				return;
			}
		}
		const label = target.closest("[data-label]")?.getAttribute("data-label");
		if (label) {
			const paths = clickSelect(event, label);
			if (!event.shiftKey) startMove(event, paths);
			return;
		}
		const hit = hitNode(w.x, w.y);
		if (!hit) {
			const section = sectionAt(w.x, w.y);
			if (section) {
				const paths = clickSelect(event, section.path);
				if (!event.shiftKey) startMove(event, paths);
				return;
			}
			if (!event.shiftKey) select(null);
			setDrag({ kind: "marquee", wx: w.x, wy: w.y, sx: event.clientX, sy: event.clientY, base: event.shiftKey ? getState().selected : [] });
			return;
		}
		if (itemOf(hit.box.root)?.kind === "board") {
			clickSelect(event, hit.path);
			return;
		}
		const path = pickPath(hit.path, hit.box.root, event.metaKey || event.ctrlKey);
		const paths = clickSelect(event, path);
		if (event.shiftKey) return;
		if (isPositioned(nodeOf(path))) startMove(event, paths);
		else setDrag({ kind: "reorder", path, sx: event.clientX, sy: event.clientY, active: false });
	};

	const onPointerMove = (event: React.PointerEvent) => {
		const w = toWorld(event.clientX, event.clientY);
		if (!drag) {
			if (editing) return;
			const next = tool === "move" ? hoverPathAt(event, w.x, w.y) : null;
			if (next !== getState().hover) setState({ hover: next });
			return;
		}
		const dx = event.clientX - drag.sx;
		const dy = event.clientY - drag.sy;
		const far = Math.abs(dx) > MIN_DRAG || Math.abs(dy) > MIN_DRAG;
		if (drag.kind === "pan") {
			setView({ zoom: v.zoom, x: drag.vx + dx, y: drag.vy + dy });
		} else if (drag.kind === "marquee") {
			const rect = { x: Math.min(drag.wx, w.x), y: Math.min(drag.wy, w.y), w: Math.abs(w.x - drag.wx), h: Math.abs(w.y - drag.wy) };
			setMarquee(rect);
			const hits = items.filter((i) => i.kind !== "board" && i.x < rect.x + rect.w && i.x + i.w > rect.x && i.y < rect.y + rect.h && i.y + i.h > rect.y).map((i) => i.root);
			const next = [...drag.base, ...hits.filter((h) => !drag.base.includes(h))];
			if (next.join() !== getState().selected.join()) selectMany(next);
		} else if (drag.kind === "move") {
			if (!far && !drag.moved) return;
			if (!drag.moved) setDrag({ ...drag, moved: true });
			let mx = dx / v.zoom;
			let my = dy / v.zoom;
			if (event.shiftKey) {
				if (Math.abs(mx) > Math.abs(my)) my = 0;
				else mx = 0;
			}
			const r = { ...drag.rect, x: drag.rect.x + mx, y: drag.rect.y + my };
			const snap = event.metaKey
				? { dx: 0, dy: 0, guides: [] }
				: snapRect(r, snapTargets(drag.starts.map((s) => s.path)), { x: event.shiftKey && mx === 0 ? [] : [r.x, r.x + r.w / 2, r.x + r.w], y: event.shiftKey && my === 0 ? [] : [r.y, r.y + r.h / 2, r.y + r.h] });
			setGuides(snap.guides);
			setOffset({ paths: drag.starts.map((s) => s.path), dx: Math.round(mx + snap.dx), dy: Math.round(my + snap.dy) });
		} else if (drag.kind === "reorder") {
			if (!far && !drag.active) return;
			if (!drag.active) setDrag({ ...drag, active: true });
			setDrop(dropTarget(drag.path, w.x, w.y));
		} else if (drag.kind === "resize") {
			const r = { ...drag.rect };
			const ddx = dx / v.zoom;
			const ddy = dy / v.zoom;
			if (drag.edge.includes("e")) r.w = drag.rect.w + ddx;
			if (drag.edge.includes("s")) r.h = drag.rect.h + ddy;
			if (drag.edge.includes("w")) {
				r.x = drag.rect.x + ddx;
				r.w = drag.rect.w - ddx;
			}
			if (drag.edge.includes("n")) {
				r.y = drag.rect.y + ddy;
				r.h = drag.rect.h - ddy;
			}
			if (event.shiftKey && drag.edge.length === 2) {
				const ratio = drag.rect.w / drag.rect.h;
				if (r.w / r.h > ratio) r.w = r.h * ratio;
				else r.h = r.w / ratio;
				if (drag.edge.includes("w")) r.x = drag.rect.x + drag.rect.w - r.w;
				if (drag.edge.includes("n")) r.y = drag.rect.y + drag.rect.h - r.h;
			}
			const xs = drag.edge.includes("e") ? [r.x + r.w] : drag.edge.includes("w") ? [r.x] : [];
			const ys = drag.edge.includes("s") ? [r.y + r.h] : drag.edge.includes("n") ? [r.y] : [];
			const snap = drag.frame && !event.metaKey ? snapRect(r, snapTargets([drag.path]), { x: xs, y: ys }) : { dx: 0, dy: 0, guides: [] };
			if (drag.edge.includes("e")) r.w += snap.dx;
			if (drag.edge.includes("w")) {
				r.x += snap.dx;
				r.w -= snap.dx;
			}
			if (drag.edge.includes("s")) r.h += snap.dy;
			if (drag.edge.includes("n")) {
				r.y += snap.dy;
				r.h -= snap.dy;
			}
			setGuides(snap.guides);
			setResize({ path: drag.path, rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.max(1, Math.round(r.w)), h: Math.max(1, Math.round(r.h)) } });
		} else if (drag.kind === "create") {
			if (!far && !drag.moved) return;
			if (!drag.moved) setDrag({ ...drag, moved: true });
			let x2 = w.x;
			let y2 = w.y;
			if (event.shiftKey) {
				const side = Math.max(Math.abs(x2 - drag.wx), Math.abs(y2 - drag.wy));
				x2 = drag.wx + Math.sign(x2 - drag.wx || 1) * side;
				y2 = drag.wy + Math.sign(y2 - drag.wy || 1) * side;
			}
			const snap = tool === "frame" || tool === "section" ? snapRect({ x: x2, y: y2, w: 0, h: 0 }, snapTargets([]), { x: [x2], y: [y2] }) : { dx: 0, dy: 0, guides: [] };
			x2 += snap.dx;
			y2 += snap.dy;
			setGuides(snap.guides);
			setCreateRect({
				x: Math.round(Math.min(drag.wx, x2)),
				y: Math.round(Math.min(drag.wy, y2)),
				w: Math.round(Math.abs(x2 - drag.wx)),
				h: Math.round(Math.abs(y2 - drag.wy)),
			});
		}
	};

	const finishCreate = (d: Extract<Drag, { kind: "create" }>) => {
		const rect = d.moved && createRect && createRect.w > 2 && createRect.h > 2 ? createRect : null;
		const container = containerAt(d.wx, d.wy);
		if (tool === "frame") {
			if (container) insertMarkup(TEMPLATES.frame(rect?.w, rect?.h), container);
			else addFrame(rect ? { w: rect.w, h: rect.h } : { w: 1440, h: 900 }, rect ? { x: rect.x, y: rect.y } : { x: Math.round(d.wx), y: Math.round(d.wy) });
		} else if (tool === "section") {
			addSection({ x: rect?.x ?? d.wx, y: rect?.y ?? d.wy });
		} else if (!container) {
			toast(`Draw the ${tool === "text" ? "text" : "rectangle"} inside a frame`, "error");
		} else if (tool === "rect") {
			insertMarkup(TEMPLATES.rect(rect?.w, rect?.h), container);
		} else if (tool === "text") {
			insertMarkup(TEMPLATES.text(), container, true);
		}
		setTool("move");
	};

	const onPointerUp = () => {
		if (drag?.kind === "move" && drag.moved && offset) {
			const { dx, dy } = offset;
			if (drag.duplicate && drag.starts.length === 1) {
				const start = drag.starts[0];
				edit((text) => {
					const copy = duplicateNode(text, start.path);
					return { source: setAttrs(copy.source, copy.path, { x: start.x + dx, y: start.y + dy }), path: copy.path };
				});
			} else {
				edit((text) => {
					let next = text;
					for (const s of drag.starts) next = setAttrs(next, s.path, { x: s.x + dx, y: s.y + dy });
					return next;
				});
			}
		} else if (drag?.kind === "reorder" && drag.active && drop) {
			edit((text) => moveNode(text, drag.path, drop.parent, drop.index));
		} else if (drag?.kind === "resize" && resize) {
			const { w, h } = resize.rect;
			if (drag.frame) {
				edit((text) => setAttrs(text, drag.path, { w, h, x: drag.origin.x + resize.rect.x - drag.rect.x, y: drag.origin.y + resize.rect.y - drag.rect.y }));
			} else {
				const node = nodeOf(drag.path);
				if (node) {
					let classes = classesOf(node);
					if (/[ew]/.test(drag.edge)) classes = write(classes, "width", `w-[${w}px]`);
					if (/[ns]/.test(drag.edge)) classes = write(classes, "height", `h-[${h}px]`);
					edit((text) => setClasses(text, drag.path, classes));
				}
			}
		} else if (drag?.kind === "create") {
			finishCreate(drag);
		}
		setDrag(null);
		setOffset(null);
		setDrop(null);
		setResize(null);
		setMarquee(null);
		setCreateRect(null);
		setGuides([]);
	};

	const onDoubleClick = (event: React.MouseEvent) => {
		if (tool !== "move") return;
		const label = eventElement(event.target)?.closest("[data-label]")?.getAttribute("data-label");
		if (label) {
			const node = nodeOf(label);
			if (node && node.tag !== "Component") setEditing({ path: label, attr: "name", value: attrString(node, "name") ?? "" });
			return;
		}
		const w = toWorld(event.clientX, event.clientY);
		const hit = hitNode(w.x, w.y);
		if (!hit || itemOf(hit.box.root)?.kind === "board") return;
		const current = getState().selection;
		const currentNode = nodeOf(current);
		const leafText = (n: typeof currentNode) => (n && elements(n.children).length === 0 && n.tag !== "Frame" ? textOf(n) : undefined);
		const text = leafText(currentNode);
		if (current && text !== undefined && (hit.path === current || hit.path.startsWith(`${current}.`))) {
			setEditing({ path: current, attr: "text", value: text });
			return;
		}
		const deeper = deeperPath(hit.path, hit.box.root);
		if (!deeper) return;
		select(deeper);
		const t = leafText(nodeOf(deeper));
		if (t !== undefined) setEditing({ path: deeper, attr: "text", value: t });
	};

	const onContextMenu = (event: React.MouseEvent) => {
		event.preventDefault();
		const w = toWorld(event.clientX, event.clientY);
		const path = hoverPathAt(event, w.x, w.y);
		if (!path) select(null);
		else if (!getState().selected.includes(path)) select(path);
		setState({ menu: { x: event.clientX, y: event.clientY, items: canvasMenu() } });
	};

	const onDrop = (event: React.DragEvent) => {
		const data = event.dataTransfer.getData("application/x-jd");
		if (!data) return;
		event.preventDefault();
		const w = toWorld(event.clientX, event.clientY);
		const container = containerAt(w.x, w.y);
		if (!container) return toast("Drop it on a frame", "error");
		const dropped: unknown = JSON.parse(data);
		const kind = typeof dropped === "object" && dropped !== null ? Reflect.get(dropped, "kind") : undefined;
		const name = typeof dropped === "object" && dropped !== null ? Reflect.get(dropped, "name") : undefined;
		if (typeof name !== "string") return;
		if (kind === "component") insertComponent(name, container);
		else if (kind === "icon") insertMarkup(TEMPLATES.icon(name), container);
	};

	const commitEditing = () => {
		if (!editing) return;
		const { path, value, attr, fresh } = editing;
		setEditing(null);
		if (fresh && !value.trim()) {
			undo();
			return;
		}
		edit((text) => (attr === "text" ? setText(text, path, value) : value ? setAttr(text, path, "name", value) : text), undefined, fresh);
	};

	// ── Overlay geometry, in screen pixels ───────────────────────
	const toScreen = (r: Rect): Rect => ({ x: r.x * v.zoom + v.x, y: r.y * v.zoom + v.y, w: r.w * v.zoom, h: r.h * v.zoom });
	const rectOf = (path: Path | null): Rect | null => {
		if (!path) return null;
		if (resize && resize.path === path) return resize.rect;
		const section = sections.find((s) => s.path === path);
		if (section) {
			const o = moved(path);
			return { ...section, x: section.x + (o?.dx ?? 0), y: section.y + (o?.dy ?? 0) };
		}
		return worldRect(path);
	};
	void layoutVersion;
	const selRects = selected.map((p) => ({ path: p, rect: rectOf(p) })).filter((r): r is { path: Path; rect: Rect } => r.rect !== null);
	const selBounds = unionRect(selRects.map((r) => r.rect));
	const hoverRect = hover && !selected.includes(hover) ? rectOf(hover) : null;
	const hoverNode = nodeOf(hover);
	const selNode = nodeOf(selection);
	const single = selected.length === 1 && !!selNode;
	const onBoard = page?.name === SYSTEM_PAGE;
	const canResize = single && !onBoard && selNode.tag !== "Section" && selNode.tag !== "Component" && selNode.tag !== "Icon";

	let measures: Measure[] = [];
	if (alt && selBounds && !drag) {
		if (hoverRect) measures = measureLines(selBounds, hoverRect);
		else if (selection && parentPath(selection)) {
			const parentRect = rectOf(parentPath(selection));
			if (parentRect) measures = measureLines(selBounds, parentRect);
		}
	}

	const editRect = editing?.attr === "text" ? worldRect(editing.path) : null;
	const editLabel = editing?.attr === "name" ? (itemOf(editing.path) ?? sections.find((s) => s.path === editing.path)) : null;

	const dragging = !!drag && (drag.kind === "resize" || drag.kind === "create" || (drag.kind === "move" && drag.moved) || (drag.kind === "reorder" && drag.active));
	let gridStep = 8;
	while (gridStep * v.zoom < 10) gridStep *= 2;
	const dot = gridStep * v.zoom;
	const canvasStyle: React.CSSProperties =
		prefs.dotGrid || dragging
			? {
					backgroundImage: "radial-gradient(circle, rgb(0 0 0 / 0.18) 1px, transparent 1.3px)",
					backgroundSize: `${dot}px ${dot}px`,
					backgroundPosition: `${v.x - dot / 2}px ${v.y - dot / 2}px`,
				}
			: {};
	const cursor = drag?.kind === "pan" ? "grabbing" : space || tool === "hand" ? "grab" : tool !== "move" ? "crosshair" : undefined;
	const tint = (path: Path | null) => {
		const n = nodeOf(path);
		if (!n) return "";
		return n.tag === "Component" || (isComponentTag(n.tag) && !isPositioned(n) && n.tag !== "Icon") ? " comp" : "";
	};

	return (
		<div
			ref={canvasRef}
			className="canvas"
			style={{ ...canvasStyle, cursor }}
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={onPointerUp}
			onPointerLeave={() => !drag && setState({ hover: null })}
			onDoubleClick={onDoubleClick}
			onContextMenu={onContextMenu}
			onDragOver={(e) => {
				if (e.dataTransfer.types.includes("application/x-jd")) e.preventDefault();
			}}
			onDrop={onDrop}
		>
			<div className="world" style={{ transform: `translate(${v.x}px, ${v.y}px) scale(${v.zoom})` }}>
				{sections.map((s) => {
					const o = moved(s.path);
					return (
						<div
							key={`s${s.path}`}
							className={`section${selected.includes(s.path) ? " selected" : ""}${hover === s.path ? " hover" : ""}`}
							style={{ left: s.x + (o?.dx ?? 0), top: s.y + (o?.dy ?? 0), width: s.w, height: s.h }}
						/>
					);
				})}
				{items.map((item) => {
					const o = moved(item.root);
					return (
						<div key={`${pageName}:${item.root}`} className={`frame ${item.kind}`} style={{ left: item.x + (o?.dx ?? 0), top: item.y + (o?.dy ?? 0), width: item.w, height: item.h }}>
							<FrameView
								root={item.root}
								html={item.html}
								cssVersion={cssVersion}
								width={item.w}
								height={item.h}
								onMeasure={
									item.autoSize
										? (w, h) => {
												const cur = sizes.get(item.root);
												if (cur && cur.w === w && cur.h === h) return;
												setSizes((m) => new Map(m).set(item.root, { w, h }));
											}
										: undefined
								}
							/>
						</div>
					);
				})}
			</div>

			{v.zoom >= 8 && prefs.pixelGrid && <div className="pixel-grid" style={{ backgroundSize: `${v.zoom}px ${v.zoom}px`, backgroundPosition: `${v.x}px ${v.y}px` }} />}

			{prefs.layoutGrids &&
				items.map((item) => {
					const node = item.kind === "frame" ? nodeOf(item.root) : undefined;
					const grid = parseGrid(node ? attrString(node, "grid") : undefined);
					if (!grid) return null;
					const o = moved(item.root);
					const r = toScreen({ x: item.x + (o?.dx ?? 0), y: item.y + (o?.dy ?? 0), w: item.w, h: item.h });
					return (
						<div key={`g${item.root}`} className="layout-grid" style={{ ...box(r), paddingLeft: grid.margin * v.zoom, paddingRight: grid.margin * v.zoom, gap: grid.gutter * v.zoom }}>
							{Array.from({ length: grid.columns }, (_, i) => (
								<span key={i} />
							))}
						</div>
					);
				})}

			{sections.map((s) => {
				const o = moved(s.path);
				const r = toScreen({ x: s.x + (o?.dx ?? 0), y: s.y + (o?.dy ?? 0), w: s.w, h: s.h });
				return (
					<div
						key={`sl${s.path}`}
						className={`section-label${selected.includes(s.path) ? " selected" : ""}${hover === s.path ? " hover" : ""}`}
						data-label={s.path}
						style={{ left: r.x, top: r.y - 26, maxWidth: Math.max(40, r.w) }}
					>
						{s.name}
					</div>
				);
			})}
			{items.map((item) => {
				const o = moved(item.root);
				const r = toScreen({ x: item.x + (o?.dx ?? 0), y: item.y + (o?.dy ?? 0), w: item.w, h: item.h });
				if (r.w < 24) return null;
				return (
					<div
						key={`fl${item.root}`}
						className={`frame-label ${item.kind}${selected.includes(item.root) ? " selected" : ""}${hover === item.root ? " hover" : ""}`}
						data-label={item.kind === "board" ? undefined : item.root}
						style={{ left: r.x, top: r.y - 20, maxWidth: r.w }}
					>
						<span className="frame-name">{item.kind === "component" ? `❖ ${item.label}` : item.label}</span>
						{r.w > 160 && item.sub && <span className="frame-sub">{item.sub}</span>}
					</div>
				);
			})}

			{hoverRect && !drag && <div className={`outline hover${tint(hover)}${hoverNode?.tag === "Section" ? " section" : ""}`} style={box(toScreen(hoverRect))} />}
			{selected.length > 1 && selRects.map((s) => <div key={`o${s.path}`} className={`outline selected thin${tint(s.path)}`} style={box(toScreen(s.rect))} />)}
			{selBounds && !editing && (
				<div className={`outline selected${single ? tint(selection) : ""}`} style={box(toScreen(selBounds))}>
					<div className="size-tag">
						{Math.round(selBounds.w)} × {Math.round(selBounds.h)}
					</div>
					{canResize && EDGES.map((e) => <div key={e} className={`handle ${e}${e.length === 2 ? " corner" : ""}`} data-handle={e} />)}
				</div>
			)}
			{marquee && <div className="marquee" style={box(toScreen(marquee))} />}
			{createRect && (
				<div className={`create-rect ${tool}`} style={box(toScreen(createRect))}>
					<div className="size-tag">
						{createRect.w} × {createRect.h}
					</div>
				</div>
			)}
			{guides.map((g, i) => {
				const a = g.axis === "x" ? toScreen({ x: g.at, y: g.from, w: 0, h: g.to - g.from }) : toScreen({ x: g.from, y: g.at, w: g.to - g.from, h: 0 });
				return <div key={i} className={`guide ${g.axis}`} style={{ left: a.x, top: a.y, width: Math.max(1, a.w), height: Math.max(1, a.h) }} />;
			})}
			{measures.map((m, i) => {
				const a = toScreen({ x: m.x1, y: m.y1, w: m.x2 - m.x1, h: m.y2 - m.y1 });
				return (
					<div key={i} className={`measure ${m.x1 === m.x2 ? "v" : "h"}`} style={{ left: a.x, top: a.y, width: Math.max(1, a.w), height: Math.max(1, a.h) }}>
						<span>{Math.round(m.label)}</span>
					</div>
				);
			})}
			{alt && hoverRect && !drag && <div className="outline measure-target" style={box(toScreen(hoverRect))} />}
			{drop && <div className="drop-line" style={box(toScreen(drop.line))} />}
			{editing && (editRect || editLabel) && (
				<input
					className="inline-edit"
					autoFocus
					onFocus={(e) => e.currentTarget.select()}
					value={editing.value}
					style={box(
						editRect
							? toScreen(editRect)
							: {
									x: toScreen(editLabel!).x,
									y: toScreen(editLabel!).y - (sections.some((s) => s.path === editing.path) ? 26 : 22),
									w: Math.max(200, Math.min(toScreen(editLabel!).w, 400)),
									h: 22,
								},
					)}
					onChange={(e) => setEditing({ ...editing, value: e.target.value })}
					onKeyDown={(e) => {
						if (e.key === "Enter") commitEditing();
						if (e.key === "Escape") {
							if (editing.fresh && !editing.value.trim()) undo();
							setEditing(null);
						}
						e.stopPropagation();
					}}
					onBlur={commitEditing}
					onPointerDown={(e) => e.stopPropagation()}
				/>
			)}
			<CommentLayer items={items} toScreen={toScreen} size={size} />
			{prefs.rulers && <Rulers view={v} width={size.w} height={size.h} selection={selBounds} />}
			{items.length === 0 && page && !page.error && (
				<div className="canvas-empty">
					<p>This page is empty.</p>
					<p className="muted">Press F and drag to draw a frame, or write a &lt;Section&gt; in {page.name}.design.jsx.</p>
				</div>
			)}
		</div>
	);
}

function box(r: Rect): React.CSSProperties {
	return { left: r.x, top: r.y, width: r.w, height: r.h };
}

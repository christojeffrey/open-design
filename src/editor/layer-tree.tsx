import { getDefaultStore, useAtomValue } from "jotai";
import { useEffect, useRef, useState } from "react";
import { moveNode } from "../core/edit";
import { type ElementNode, type Path, childPath, elements, nodeAt, parentPath, isWithin, hasAttribute, childIndex, DOCUMENT_ROOT } from "../core/parse";
import { canHaveChildren } from "../core/render";
import { toggleAttribute } from "./actions";
import { layerIcon, layerLabel } from "./layer-labels";
import type { LayerDropTarget, LayerRow } from "./layer-tree.types";
import { selectionMenu } from "./menu-items";
import { edit } from "./page-edits";
import { currentPageAtom, primarySelectionAtom, projectAtom, select, selectedPathsAtom, toggleSelectedPath } from "./project.atoms";
import { SearchField } from "./search-field";
import { hoverAtom, menuAtom } from "./ui.atoms";
import { Icon, IconButton } from "./ui";

/** The height of a `.layer` row in editor.css. The list renders only the rows in view, so a page with thousands of layers stays fast. */
const LAYER_ROW_HEIGHT = 28;
const ROW_OVERSCAN = 10;
const store = getDefaultStore();

export function LayerTree() {
	const page = useAtomValue(currentPageAtom);
	const selected = useAtomValue(selectedPathsAtom);
	const hover = useAtomValue(hoverAtom);
	const initialCollapsedPaths = new Set<Path>();
	const [collapsed, setCollapsed] = useState(initialCollapsedPaths);
	const [query, setQuery] = useState("");
	const [dragging, setDragging] = useState<Path | null>(null);
	const [dropTarget, setDropTarget] = useState<LayerDropTarget | null>(null);
	const selection = useAtomValue(primarySelectionAtom);
	const listRef = useRef<HTMLDivElement>(null);
	const rowsRef = useRef<LayerRow[]>([]);
	const [scrollTop, setScrollTop] = useState(0);
	const [listHeight, setListHeight] = useState(0);

	useEffect(() => {
		const list = listRef.current;
		if (!list) return;
		const observer = new ResizeObserver(() => setListHeight(list.clientHeight));
		observer.observe(list);
		return () => observer.disconnect();
	}, []);

	// Open the parents of the selection and scroll it into view.
	useEffect(() => {
		if (!selection) return;
		const parts = selection.split(".");
		setCollapsed((collapsedPaths) => {
			const nextPaths = new Set(collapsedPaths);
			for (let index = 1; index < parts.length; index++) {
				const ancestorPath = parts.slice(0, index).join(".");
				nextPaths.delete(ancestorPath);
			}
			return nextPaths.size === collapsedPaths.size ? collapsedPaths : nextPaths;
		});
		requestAnimationFrame(() => {
			const list = listRef.current;
			const index = rowsRef.current.findIndex((row) => row.path === selection);
			if (!list || index < 0) return;
			const top = index * LAYER_ROW_HEIGHT;
			if (top < list.scrollTop) list.scrollTop = top;
			else if (top + LAYER_ROW_HEIGHT > list.scrollTop + list.clientHeight) list.scrollTop = top + LAYER_ROW_HEIGHT - list.clientHeight;
		});
	}, [selection]);

	const onDrop = () => {
		if (!dragging || !dropTarget || !page?.designTree) return;
		const { path, where } = dropTarget;
		const node = nodeAt(page.designTree, path);
		if (!node) return;
		const parent = parentPath(path);
		const index = childIndex(path);
		const [toParent, toIndex] = where === "inside" ? [path, elements(node.children).length] : [parent, where === "before" ? index : index + 1];
		edit((text) => moveNode(text, dragging, toParent, toIndex));
		setDragging(null);
		setDropTarget(null);
	};

	const toggleCollapsed = (path: Path, { subtree }: { subtree: boolean }) =>
		setCollapsed((collapsedPaths) => {
			const nextPaths = new Set(collapsedPaths);
			const willCollapse = !nextPaths.has(path);
			const node = page?.designTree ? nodeAt(page.designTree, path) : undefined;
			const setLayerCollapsed = (layerPath: Path, layerNode: ElementNode | undefined) => {
				if (willCollapse) nextPaths.add(layerPath);
				else nextPaths.delete(layerPath);
				if (!subtree || !layerNode) return;
				elements(layerNode.children).forEach((child, index) => {
					const path = childPath(layerPath, index);
					setLayerCollapsed(path, child);
				});
			};
			setLayerCollapsed(path, node);
			return nextPaths;
		});

	const collapseAll = () => {
		const topLevelNodes = elements(page?.designTree?.children ?? []);
		const topLevelPaths = topLevelNodes.map((_, index) => String(index));
		const topLevelCollapsedPaths = new Set(topLevelPaths);
		setCollapsed(topLevelCollapsedPaths);
	};

	const lowerCaseQuery = query.trim().toLowerCase();
	const topLevelNodes = elements(page?.designTree?.children ?? []);
	const rows = layerRows(topLevelNodes, collapsed, lowerCaseQuery);
	rowsRef.current = rows;

	const rowsAbove = Math.floor(scrollTop / LAYER_ROW_HEIGHT) - ROW_OVERSCAN;
	const rowsThroughView = Math.ceil((scrollTop + listHeight) / LAYER_ROW_HEIGHT) + ROW_OVERSCAN;
	const firstRow = Math.max(0, rowsAbove);
	const endRow = Math.min(rows.length, rowsThroughView);

	const renderRow = ({ path, node, depth, hiddenParent, open, hasChildren }: LayerRow) => {
		const { icon, tone } = layerIcon(node);
		const { text, subtitle } = layerLabel(node);
		const hidden = hasAttribute(node, "hidden");
		const locked = hasAttribute(node, "locked");
		const dropMark = dropTarget?.path === path ? ` drop-${dropTarget.where}` : "";
		const isSelected = selected.includes(path);
		const inSelected = !isSelected && selected.some((selectedPath) => isWithin(path, selectedPath));
		const className = `layer${isSelected ? " selected" : ""}${inSelected ? " in-selected" : ""}${hover === path ? " hover" : ""}${hidden || hiddenParent ? " is-hidden" : ""}${dropMark}${depth === 0 ? " top" : ""}`;
		const collapseLabel = open ? "Collapse" : "Expand";
		const collapseIcon = open ? "ChevronDown" : "ChevronRight";
		const toneClassName = tone ? ` ${tone}` : "";
		const lockLabel = locked ? "Unlock" : "Lock";
		const hideLabel = hidden ? "Show" : "Hide";
		const lockIcon = locked ? "Lock" : "LockOpen";
		const hideIcon = hidden ? "EyeOff" : "Eye";
		const openContextMenu = (event: React.MouseEvent) => {
			event.preventDefault();
			if (!store.get(selectedPathsAtom).includes(path)) select(path);
			const items = selectionMenu();
			store.set(menuAtom, { x: event.clientX, y: event.clientY, items });
		};
		const dragOver = (event: React.DragEvent) => {
			if (!dragging || isWithin(path, dragging)) return;
			event.preventDefault();
			const rect = event.currentTarget.getBoundingClientRect();
			const fraction = (event.clientY - rect.top) / rect.height;
			const { components } = store.get(projectAtom);
			const inside = canHaveChildren(node, components) && fraction > 0.3 && fraction < 0.7;
			const where = inside ? "inside" : fraction < 0.5 ? "before" : "after";
			setDropTarget({ path, where });
		};
		return (
			<div
				key={path}
				data-layer={path}
				className={className}
				style={{ paddingLeft: 4 + depth * 14 }}
				draggable={node.tag !== "Section"}
				onClick={(event) => {
					if (event.shiftKey || event.metaKey) toggleSelectedPath(path);
					else select(path);
				}}
				onDoubleClick={() => store.set(menuAtom, null)}
				onContextMenu={openContextMenu}
				onMouseEnter={() => store.set(hoverAtom, path)}
				onMouseLeave={() => store.set(hoverAtom, null)}
				onDragStart={(event) => {
					setDragging(path);
					event.dataTransfer.effectAllowed = "move";
				}}
				onDragEnd={() => {
					setDragging(null);
					setDropTarget(null);
				}}
				onDragOver={dragOver}
				onDrop={(event) => {
					event.preventDefault();
					onDrop();
				}}
			>
				<button
					type="button"
					className="twisty"
					tabIndex={-1}
					aria-label={collapseLabel}
					onClick={(event) => {
						event.stopPropagation();
						toggleCollapsed(path, { subtree: event.altKey });
					}}
				>
					{hasChildren && <Icon name={collapseIcon} size={10} />}
				</button>
				<Icon name={icon} size={12} className={`layer-icon${toneClassName}`} />
				<span className="layer-text">{text}</span>
				{subtitle && <span className="layer-sub">{subtitle}</span>}
				<span className="layer-tools">
					<button
						type="button"
						className={locked ? "on" : ""}
						title={lockLabel}
						aria-label={lockLabel}
						onClick={(event) => {
							event.stopPropagation();
							toggleAttribute("locked", [path]);
						}}
					>
						<Icon name={lockIcon} size={12} />
					</button>
					<button
						type="button"
						className={hidden ? "on" : ""}
						title={hideLabel}
						aria-label={hideLabel}
						onClick={(event) => {
							event.stopPropagation();
							toggleAttribute("hidden", [path]);
						}}
					>
						<Icon name={hideIcon} size={12} />
					</button>
				</span>
			</div>
		);
	};

	const rowsInView = rows.slice(firstRow, endRow);
	const spaceAbove = firstRow * LAYER_ROW_HEIGHT;
	const spaceBelow = (rows.length - endRow) * LAYER_ROW_HEIGHT;
	const hasNoRows = rows.length === 0;
	const hasNoMatch = lowerCaseQuery !== "" && hasNoRows;
	const hasNoLayers = lowerCaseQuery === "" && hasNoRows && page !== undefined;

	return (
		<section className="layers-section">
			<div className="psec-head">
				<span className="psec-title static">Layers</span>
				<div className="psec-actions">
					<IconButton icon="ListCollapse" title="Collapse all (⌥ + click a twisty folds a subtree)" onClick={collapseAll} />
				</div>
			</div>
			<SearchField label="Search layers" placeholder="Search layers…" query={query} onChange={setQuery} />
			<div ref={listRef} className="layer-list" onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)} onPointerDown={(event) => event.target === event.currentTarget && select(null)}>
				<div style={{ height: spaceAbove }} />
				{rowsInView.map(renderRow)}
				<div style={{ height: spaceBelow }} />
				{hasNoMatch && <p className="hint pad">No layer matches “{query}”.</p>}
				{hasNoLayers && <p className="hint pad">No layers. Press F and drag on the canvas.</p>}
			</div>
		</section>
	);
}

/** The rows of the open layers. A query opens every layer and keeps only the layers that match it or hold a match. */
function layerRows(nodes: ElementNode[], collapsed: Set<Path>, lowerCaseQuery: string, parent: Path | null = DOCUMENT_ROOT, depth = 0, hiddenParent = false): LayerRow[] {
	return nodes.flatMap((node, index) => {
		if (lowerCaseQuery && !subtreeContainsQuery(node, lowerCaseQuery)) return [];
		const path = childPath(parent, index);
		const childNodes = elements(node.children);
		const open = lowerCaseQuery ? true : !collapsed.has(path);
		const row = { path, node, depth, hiddenParent, open, hasChildren: childNodes.length > 0 };
		if (!open || childNodes.length === 0) return [row];
		const hidden = hasAttribute(node, "hidden");
		const childRows = layerRows(childNodes, collapsed, lowerCaseQuery, path, depth + 1, hidden || hiddenParent);
		return [row, ...childRows];
	});
}

function subtreeContainsQuery(node: ElementNode, lowerCaseQuery: string): boolean {
	if (layerContainsQuery(node, lowerCaseQuery)) return true;
	return elements(node.children).some((child) => subtreeContainsQuery(child, lowerCaseQuery));
}

function layerContainsQuery(node: ElementNode, lowerCaseQuery: string): boolean {
	const { text, subtitle } = layerLabel(node);
	const labelText = `${text} ${subtitle ?? ""} ${node.tag}`.toLowerCase();
	return labelText.includes(lowerCaseQuery);
}

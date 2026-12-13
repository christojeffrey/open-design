/** The left panel: pages and layers on the File tab, components, icons, text styles and colors on the Assets tab. */
import { useEffect, useMemo, useRef, useState } from "react";
import { nodeClasses, moveNode } from "../core/edit";
import { ICONS, iconFileName } from "../core/icons";
import { type ElementNode, type Path, stringAttribute, childPath, elements, isComponentTag, nodeAt, parentPath, elementText } from "../core/parse";
import { COMPONENTS_PAGE, PAGE_SUFFIX, instanceCounts, isLibraryPage } from "../core/project";
import { LAYER_ATTRIBUTES } from "../core/render";
import { SYSTEM_PAGE } from "../core/tokens";
import { TEMPLATES, canHaveChildren, insertComponent, insertMarkup, insertTarget, newComponent, toggleAttribute } from "./actions";
import { CommentsPanel, useOpenCommentCount } from "./Comments";
import { canvasMenu } from "./Menus";
import { deletePage, duplicatePage, newPage, renamePage } from "./pages";
import { usePalette } from "./palette";
import { openSystem } from "./system";
import { type MenuItem, currentPage, edit, getState, primarySelection, select, setPrefs, setState, toggleSelect, useStore } from "./store";
import { Icon, IconButton, type IconName, PanelSection, Swatch, plural } from "./ui";

function layerIcon(node: ElementNode): { icon: IconName; tone?: "comp" | "frame" } {
	if (node.tag === "Section") return { icon: "SquareDashed" };
	if (node.tag === "Frame") return { icon: "Frame", tone: "frame" };
	if (node.tag === "Component") return { icon: "Component", tone: "comp" };
	if (node.tag === "Prop") return { icon: "SlidersHorizontal", tone: "comp" };
	if (node.tag === "Variant") return { icon: "Shapes", tone: "comp" };
	if (node.tag === "Slot") return { icon: "SquareDashedBottom", tone: "comp" };
	if (node.tag === "Icon") return { icon: "Smile" };
	if (node.tag === "Collection") return { icon: "Layers" };
	if (node.tag === "Variable") return { icon: "Variable" };
	if (node.tag === "TextStyle") return { icon: "Type" };
	if (isComponentTag(node.tag)) return { icon: "Diamond", tone: "comp" };
	if (node.tag === "img") return { icon: "Image" };
	if (node.tag === "input" || node.tag === "textarea") return { icon: "TextCursorInput" };
	const classes = nodeClasses(node);
	if (classes.includes("flex") || classes.includes("inline-flex")) return { icon: classes.includes("flex-col") ? "Rows3" : "Columns3" };
	if (classes.includes("grid")) return { icon: "Grid2x2" };
	if (elements(node.children).length === 0 && elementText(node) !== undefined) return { icon: "Type" };
	return { icon: "Square" };
}

function layerLabel(node: ElementNode): { text: string; sub?: string } {
	const name = stringAttribute(node, "name");
	if (node.tag === "Frame") return { text: name ?? "Frame", sub: stringAttribute(node, "id") };
	if (node.tag === "Section" || node.tag === "Component" || node.tag === "Collection" || node.tag === "Variable" || node.tag === "TextStyle") return { text: name ?? node.tag };
	if (node.tag === "Prop") return { text: name ?? "prop", sub: stringAttribute(node, "values") ?? "text" };
	if (node.tag === "Variant") return { text: node.attributes.filter((attribute) => attribute.name !== "class").map((attribute) => `${attribute.name}=${attribute.value}`).join(" ") || "variant" };
	if (node.tag === "Icon") return { text: name ?? "icon" };
	const text = elementText(node);
	if (isComponentTag(node.tag)) {
		const props = node.attributes.filter((attribute) => !LAYER_ATTRIBUTES.includes(attribute.name)).map((attribute) => `${attribute.value}`).join(" ");
		return { text: name ?? node.tag, sub: [props, text].filter(Boolean).join(" · ") };
	}
	if (name) return { text: name, sub: node.tag };
	if (text && elements(node.children).length === 0) return { text };
	return { text: node.tag, sub: nodeClasses(node).slice(0, 3).join(" ") };
}

function PageRow({ name, label, icon, frames, error, active }: { name: string; label: string; icon: IconName; frames: number | null; error: { line: number; message: string } | null; active: boolean }) {
	const library = isLibraryPage(name);
	const items: MenuItem[] = [
		{ label: "Open", run: () => select(null, name) },
		{ label: "Rename", run: () => renamePage(name) },
		{ label: "Duplicate", run: () => duplicatePage(name) },
		"separator",
		{ label: "Delete", run: () => deletePage(name), danger: true },
	];
	return (
		<button
			type="button"
			className={`page-row${active ? " active" : ""}`}
			onClick={() => select(null, name)}
			onDoubleClick={library ? undefined : () => renamePage(name)}
			onContextMenu={
				library
					? undefined
					: (event) => {
							event.preventDefault();
							setState({ menu: { x: event.clientX, y: event.clientY, items } });
						}
			}
			title={`${name}${PAGE_SUFFIX}`}
		>
			<Icon name={icon} size={12} className={name === COMPONENTS_PAGE ? "comp" : ""} />
			<span className="ellipsis">{label}</span>
			{error && <span className="dot bad" title={`Line ${error.line}: ${error.message}`} />}
			<span className="page-count">{frames || ""}</span>
		</button>
	);
}

/** The Library group (the system page and the components page) first, then the feature pages. */
function Pages() {
	const pages = useStore((state) => state.pages);
	const page = useStore((state) => state.page);
	const open = useStore((state) => state.prefs.pagesOpen);
	const system = pages.find((page) => page.name === SYSTEM_PAGE);
	const components = pages.find((page) => page.name === COMPONENTS_PAGE);
	const features = pages.filter((page) => !isLibraryPage(page.name)).sort((first, second) => first.name.localeCompare(second.name));
	return (
		<section className="pages-section">
			<div className="psec-head">
				<button type="button" className="psec-title" onClick={() => setPrefs({ pagesOpen: !open })} aria-expanded={open}>
					<Icon name={open ? "ChevronDown" : "ChevronRight"} size={12} />
					Pages
				</button>
				<div className="psec-actions">
					<IconButton icon="Plus" title="New page" onClick={newPage} />
				</div>
			</div>
			{open && (
				<div className="page-list">
					<div className="page-group">Library</div>
					{system ? (
						<PageRow name={system.name} label="System" icon="Palette" frames={null} error={system.error} active={page === system.name} />
					) : (
						<button type="button" className="page-row ghost" onClick={openSystem}>
							<Icon name="Palette" size={12} />
							<span>Add the system page</span>
						</button>
					)}
					{components && <PageRow name={components.name} label="Components" icon="Component" frames={null} error={components.error} active={page === components.name} />}
					<div className="page-group">Features</div>
					{features.map((candidatePage) => (
						<PageRow key={candidatePage.name} name={candidatePage.name} label={candidatePage.name} icon="File" frames={candidatePage.frames.length} error={candidatePage.error} active={page === candidatePage.name} />
					))}
				</div>
			)}
		</section>
	);
}

function layerMatchesQuery(node: ElementNode, query: string): boolean {
	const { text, sub } = layerLabel(node);
	return `${text} ${sub ?? ""} ${node.tag}`.toLowerCase().includes(query);
}

/** The height of a `.layer` row in editor.css. The list renders only the rows in view, so a page with thousands of layers stays fast. */
const LAYER_ROW_HEIGHT = 28;
const ROW_OVERSCAN = 10;

type LayerRow = { path: Path; node: ElementNode; depth: number; hiddenParent: boolean; open: boolean; hasChildren: boolean };

function LayerTree() {
	const page = useStore(currentPage);
	const selected = useStore((state) => state.selected);
	const hover = useStore((state) => state.hover);
	const [collapsed, setCollapsed] = useState(new Set<Path>());
	const [query, setQuery] = useState("");
	const [dragging, setDragging] = useState<Path | null>(null);
	const [target, setTarget] = useState<{ path: Path; where: "before" | "after" | "inside" } | null>(null);
	const selection = useStore(primarySelection);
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
			const next = new Set(collapsedPaths);
			for (let index = 1; index < parts.length; index++) next.delete(parts.slice(0, index).join("."));
			return next.size === collapsedPaths.size ? collapsedPaths : next;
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
		if (!dragging || !target || !page?.designTree) return;
		const { path, where } = target;
		const node = nodeAt(page.designTree, path);
		if (!node) return;
		const parent = parentPath(path);
		const index = Number(path.split(".").pop());
		const [toParent, toIndex] = where === "inside" ? [path, elements(node.children).length] : [parent, where === "before" ? index : index + 1];
		edit((text) => moveNode(text, dragging, toParent, toIndex));
		setDragging(null);
		setTarget(null);
	};

	const toggleOpen = (path: Path, all: boolean) =>
		setCollapsed((collapsedPaths) => {
			const next = new Set(collapsedPaths);
			const close = !next.has(path);
			const node = page?.designTree ? nodeAt(page.designTree, path) : undefined;
			const apply = (path: Path, layerNode: ElementNode | undefined) => {
				if (close) next.add(path);
				else next.delete(path);
				if (all && layerNode) elements(layerNode.children).forEach((node, index) => apply(childPath(path, index), node));
			};
			apply(path, node);
			return next;
		});

	const normalizedQuery = query.trim().toLowerCase();
	const rows: LayerRow[] = [];
	const visit = (nodes: ElementNode[], base: Path | null, depth: number, hiddenParent: boolean) => {
		nodes.forEach((node, index) => {
			const path = childPath(base, index);
			const kids = elements(node.children);
			const open = normalizedQuery ? true : !collapsed.has(path);
			const subtreeMatches = (candidate: ElementNode): boolean => layerMatchesQuery(candidate, normalizedQuery) || elements(candidate.children).some(subtreeMatches);
			if (normalizedQuery && !subtreeMatches(node)) return;
			rows.push({ path, node, depth, hiddenParent, open, hasChildren: kids.length > 0 });
			const hidden = node.attributes.some((attribute) => attribute.name === "hidden");
			if (open && kids.length) visit(kids, path, depth + 1, hidden || hiddenParent);
		});
	};
	if (page?.designTree) visit(elements(page.designTree.children), null, 0, false);
	rowsRef.current = rows;

	const firstRow = Math.max(0, Math.floor(scrollTop / LAYER_ROW_HEIGHT) - ROW_OVERSCAN);
	const endRow = Math.min(rows.length, Math.ceil((scrollTop + listHeight) / LAYER_ROW_HEIGHT) + ROW_OVERSCAN);

	const renderRow = ({ path, node, depth, hiddenParent, open, hasChildren }: LayerRow) => {
		const { icon, tone } = layerIcon(node);
		const { text, sub } = layerLabel(node);
		const hidden = node.attributes.some((attribute) => attribute.name === "hidden");
		const locked = node.attributes.some((attribute) => attribute.name === "locked");
		const mark = target?.path === path ? ` drop-${target.where}` : "";
		const isSelected = selected.includes(path);
		const inSelected = !isSelected && selected.some((selectedPath) => path.startsWith(`${selectedPath}.`));
		return (
			<div
				key={path}
				data-layer={path}
				className={`layer${isSelected ? " selected" : ""}${inSelected ? " in-selected" : ""}${hover === path ? " hover" : ""}${hidden || hiddenParent ? " is-hidden" : ""}${mark}${depth === 0 ? " top" : ""}`}
				style={{ paddingLeft: 4 + depth * 14 }}
				draggable={node.tag !== "Section"}
				onClick={(event) => {
					if (event.shiftKey || event.metaKey) toggleSelect(path);
					else select(path);
				}}
				onDoubleClick={() => setState({ menu: null })}
				onContextMenu={(event) => {
					event.preventDefault();
					if (!getState().selected.includes(path)) select(path);
					setState({ menu: { x: event.clientX, y: event.clientY, items: canvasMenu() } });
				}}
				onMouseEnter={() => setState({ hover: path })}
				onMouseLeave={() => setState({ hover: null })}
				onDragStart={(event) => {
					setDragging(path);
					event.dataTransfer.effectAllowed = "move";
				}}
				onDragEnd={() => {
					setDragging(null);
					setTarget(null);
				}}
				onDragOver={(event) => {
					if (!dragging || path === dragging || path.startsWith(`${dragging}.`)) return;
					event.preventDefault();
					const rect = event.currentTarget.getBoundingClientRect();
					const fraction = (event.clientY - rect.top) / rect.height;
					const inside = canHaveChildren(node) && fraction > 0.3 && fraction < 0.7;
					setTarget({ path, where: inside ? "inside" : fraction < 0.5 ? "before" : "after" });
				}}
				onDrop={(event) => {
					event.preventDefault();
					onDrop();
				}}
			>
				<button
					type="button"
					className="twisty"
					tabIndex={-1}
					aria-label={open ? "Collapse" : "Expand"}
					onClick={(event) => {
						event.stopPropagation();
						toggleOpen(path, event.altKey);
					}}
				>
					{hasChildren && <Icon name={open ? "ChevronDown" : "ChevronRight"} size={10} />}
				</button>
				<Icon name={icon} size={12} className={`layer-icon${tone ? ` ${tone}` : ""}`} />
				<span className="layer-text">{text}</span>
				{sub && <span className="layer-sub">{sub}</span>}
				<span className="layer-tools">
					<button
						type="button"
						className={locked ? "on" : ""}
						title={locked ? "Unlock" : "Lock"}
						aria-label={locked ? "Unlock" : "Lock"}
						onClick={(event) => {
							event.stopPropagation();
							toggleAttribute("locked", [path]);
						}}
					>
						<Icon name={locked ? "Lock" : "LockOpen"} size={12} />
					</button>
					<button
						type="button"
						className={hidden ? "on" : ""}
						title={hidden ? "Show" : "Hide"}
						aria-label={hidden ? "Show" : "Hide"}
						onClick={(event) => {
							event.stopPropagation();
							toggleAttribute("hidden", [path]);
						}}
					>
						<Icon name={hidden ? "EyeOff" : "Eye"} size={12} />
					</button>
				</span>
			</div>
		);
	};

	return (
		<section className="layers-section">
			<div className="psec-head">
				<span className="psec-title static">Layers</span>
				<div className="psec-actions">
					<IconButton icon="ListCollapse" title="Collapse all (⌥ + click a twisty folds a subtree)" onClick={() => setCollapsed(new Set(page?.designTree ? elements(page.designTree.children).map((_, index) => String(index)) : []))} />
				</div>
			</div>
			<div className="search">
				<Icon name="Search" size={12} />
				<input aria-label="Search layers" placeholder="Search layers…" value={query} onChange={(event) => setQuery(event.target.value)} />
				{query && <IconButton icon="X" title="Clear the search" onClick={() => setQuery("")} />}
			</div>
			<div ref={listRef} className="layer-list" onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)} onPointerDown={(event) => event.target === event.currentTarget && select(null)}>
				<div style={{ height: firstRow * LAYER_ROW_HEIGHT }} />
				{rows.slice(firstRow, endRow).map(renderRow)}
				<div style={{ height: (rows.length - endRow) * LAYER_ROW_HEIGHT }} />
				{normalizedQuery && rows.length === 0 && <p className="hint pad">No layer matches “{query}”.</p>}
				{!normalizedQuery && rows.length === 0 && page && <p className="hint pad">No layers. Press F and drag on the canvas.</p>}
			</div>
		</section>
	);
}

function Assets() {
	const project = useStore((state) => state.project);
	const counts = useMemo(() => instanceCounts(project), [project]);
	const palette = usePalette();
	const selected = useStore((state) => state.selected);
	const [query, setQuery] = useState("");
	const normalizedQuery = query.trim().toLowerCase();
	const byPage = new Map<string, string[]>();
	for (const [name, componentDefinition] of project.components) {
		if (normalizedQuery && !name.toLowerCase().includes(normalizedQuery)) continue;
		byPage.set(componentDefinition.page, [...(byPage.get(componentDefinition.page) ?? []), name].sort());
	}
	const iconNames = useMemo(() => {
		const key = normalizedQuery.replace(/[\s-]/g, "");
		return [...ICONS.keys()].filter((name) => !key || name.toLowerCase().includes(key)).slice(0, normalizedQuery ? 120 : 60);
	}, [normalizedQuery]);
	const canInsert = selected.length === 1 && insertTarget() !== null;
	const dragData = (kind: "component" | "icon", name: string) => (event: React.DragEvent) => {
		event.dataTransfer.setData("application/x-open-design", JSON.stringify({ kind, name }));
		event.dataTransfer.effectAllowed = "copy";
	};
	return (
		<div className="assets">
			<div className="search">
				<Icon name="Search" size={12} />
				<input aria-label="Search assets" placeholder="Search components and icons…" value={query} onChange={(event) => setQuery(event.target.value)} />
				{query && <IconButton icon="X" title="Clear the search" onClick={() => setQuery("")} />}
			</div>
			<p className="hint pad-x">{canInsert ? "Click to insert into the selection, or drag onto a frame." : "Drag onto a frame, or select a layer and click."}</p>
			<PanelSection title={`Components · ${project.components.size}`} id="assets-components" actions={<IconButton icon="Plus" title="New component" onClick={newComponent} />}>
				{byPage.size === 0 && <p className="hint">{normalizedQuery ? `No component matches “${query}”.` : "No components yet."}</p>}
				{[...byPage].map(([pageName, names]) => (
					<div key={pageName} className="asset-group">
						<div className="asset-group-title">{pageName}</div>
						{names.map((name) => {
							const componentDefinition = project.components.get(name);
							if (!componentDefinition) return null;
							return (
								<div key={name} className="asset-row" draggable onDragStart={dragData("component", name)}>
									<button type="button" className="asset-main" disabled={!canInsert} onClick={() => insertComponent(name)} title={canInsert ? `Insert <${name}>` : "Select a layer to insert into"}>
										<Icon name="Component" size={12} className="comp" />
										<span className="ellipsis">{name}</span>
										<span className="muted">{componentDefinition.props.filter((prop) => prop.values).map((prop) => prop.name).join(" · ")}</span>
									</button>
									<span className="asset-count" title={`${plural(counts.get(name) ?? 0, "instance")}`}>
										{counts.get(name) ?? 0}
									</span>
									<IconButton icon="ArrowUpRight" title="Go to main component" onClick={() => select(componentDefinition.path, componentDefinition.page)} />
								</div>
							);
						})}
					</div>
				))}
			</PanelSection>
			<PanelSection title="Elements" id="assets-elements">
				<div className="element-grid">
					{(
						[
							["Rectangle", "Square", TEMPLATES.rect()],
							["Text", "Type", TEMPLATES.text()],
							["Stack", "Rows3", TEMPLATES.frame()],
							["Image", "Image", TEMPLATES.image()],
							["Button", "RectangleHorizontal", `<button class="inline-flex h-8 items-center rounded-md bg-primary px-3 text-sm text-primary-foreground">Button</button>`],
							["Input", "TextCursorInput", `<input class="h-8 w-[240px] rounded-md border px-2.5 text-sm" placeholder="Value…" />`],
						] satisfies [string, IconName, string][]
					).map(([label, icon, markup]) => (
						<button key={label} type="button" className="element-btn" disabled={!canInsert} onClick={() => insertMarkup(markup, insertTarget(), { editText: label === "Text" })} title={canInsert ? `Insert ${label.toLowerCase()}` : "Select a layer to insert into"}>
							<Icon name={icon} size={16} />
							{label}
						</button>
					))}
				</div>
			</PanelSection>
			<PanelSection title="Icons · lucide" id="assets-icons">
				<div className="icon-grid">
					{iconNames.map((iconName) => (
						<button
							key={iconName}
							type="button"
							title={iconFileName(iconName)}
							draggable
							onDragStart={dragData("icon", iconFileName(iconName))}
							disabled={!canInsert}
							onClick={() => insertMarkup(TEMPLATES.icon(iconFileName(iconName)))}
						>
							<Icon name={iconName} size={16} />
						</button>
					))}
				</div>
			</PanelSection>
			<PanelSection title={`Text styles · ${project.system.textStyles.length}`} id="assets-type" actions={<IconButton icon="Settings2" title="Open the system page" onClick={openSystem} />}>
				{project.system.textStyles.length === 0 && <p className="hint">No text styles. Add them on the system page.</p>}
				{project.system.textStyles.map((textStyle) => (
					<button key={textStyle.name} type="button" className="list-btn" onClick={() => select(textStyle.path, SYSTEM_PAGE)}>
						<Icon name="Type" size={12} />
						{textStyle.name}
						<span className="muted ellipsis">{textStyle.classes}</span>
					</button>
				))}
			</PanelSection>
			<PanelSection title={`Colors · ${palette.length}`} id="assets-colors">
				<div className="swatch-list">
					{palette.map((token) => (
						<div key={token.name} className="swatch-row" title={token.value}>
							<Swatch color={token.value} />
							<span>{token.name}</span>
						</div>
					))}
				</div>
			</PanelSection>
		</div>
	);
}

export function LeftPanel() {
	const tab = useStore((state) => state.prefs.leftTab);
	const openComments = useOpenCommentCount();
	return (
		<div className="left-panel">
			<div className="panel-tabs">
				<button type="button" className={`panel-tab${tab === "file" ? " active" : ""}`} onClick={() => setPrefs({ leftTab: "file" })}>
					File
				</button>
				<button type="button" className={`panel-tab${tab === "assets" ? " active" : ""}`} onClick={() => setPrefs({ leftTab: "assets" })}>
					Assets
				</button>
				<button type="button" className={`panel-tab${tab === "comments" ? " active" : ""}`} onClick={() => setPrefs({ leftTab: "comments" })}>
					Comments{openComments > 0 && <span className="tab-count">{openComments}</span>}
				</button>
				<span className="spacer" />
				<IconButton icon="PanelLeftClose" title="Hide the left panel (⌥⌘1)" onClick={() => setPrefs({ showLeft: false })} />
			</div>
			{tab === "file" && (
				<>
					<Pages />
					<LayerTree />
				</>
			)}
			{tab === "assets" && (
				<div className="panel-scroll">
					<Assets />
				</div>
			)}
			{tab === "comments" && <CommentsPanel />}
		</div>
	);
}

export function goToLine(pageName: string, line: number): void {
	const page = getState().pages.find((page) => page.name === pageName);
	let best: Path | null = null;
	if (page?.designTree) {
		const visit = (nodes: ElementNode[], base: Path | null) =>
			nodes.forEach((node, index) => {
				const path = childPath(base, index);
				if (node.line <= line && node.endLine >= line) {
					best = path;
					visit(elements(node.children), path);
				}
			});
		visit(elements(page.designTree.children), null);
	}
	select(best, pageName);
}


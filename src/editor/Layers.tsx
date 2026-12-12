/** The left panel: pages and layers on the File tab, components, icons, text styles and colors on the Assets tab. */
import { useEffect, useMemo, useState } from "react";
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
import { type MenuItem, currentPage, edit, getState, select, setPrefs, setState, toggleSelect, useStore } from "./store";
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
	if (node.tag === "Variant") return { text: node.attributes.filter((a) => a.name !== "class").map((a) => `${a.name}=${a.value}`).join(" ") || "variant" };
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
					: (e) => {
							e.preventDefault();
							setState({ menu: { x: e.clientX, y: e.clientY, items } });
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
	const pages = useStore((s) => s.pages);
	const page = useStore((s) => s.page);
	const open = useStore((s) => s.prefs.pagesOpen);
	const system = pages.find((p) => p.name === SYSTEM_PAGE);
	const components = pages.find((p) => p.name === COMPONENTS_PAGE);
	const features = pages.filter((p) => !isLibraryPage(p.name)).sort((a, b) => a.name.localeCompare(b.name));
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
					{features.map((p) => (
						<PageRow key={p.name} name={p.name} label={p.name} icon="File" frames={p.frames.length} error={p.error} active={page === p.name} />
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

function LayerTree() {
	const page = useStore(currentPage);
	const selected = useStore((s) => s.selected);
	const hover = useStore((s) => s.hover);
	const [collapsed, setCollapsed] = useState(new Set<Path>());
	const [query, setQuery] = useState("");
	const [dragging, setDragging] = useState<Path | null>(null);
	const [target, setTarget] = useState<{ path: Path; where: "before" | "after" | "inside" } | null>(null);
	const selection = useStore((s) => s.selection);

	// Open the parents of the selection and scroll it into view.
	useEffect(() => {
		if (!selection) return;
		const parts = selection.split(".");
		setCollapsed((c) => {
			const next = new Set(c);
			for (let i = 1; i < parts.length; i++) next.delete(parts.slice(0, i).join("."));
			return next.size === c.size ? c : next;
		});
		requestAnimationFrame(() => document.querySelector(`[data-layer="${selection}"]`)?.scrollIntoView({ block: "nearest" }));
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
		setCollapsed((c) => {
			const next = new Set(c);
			const close = !next.has(path);
			const node = page?.designTree ? nodeAt(page.designTree, path) : undefined;
			const apply = (p: Path, n: ElementNode | undefined) => {
				if (close) next.add(p);
				else next.delete(p);
				if (all && n) elements(n.children).forEach((k, i) => apply(childPath(p, i), k));
			};
			apply(path, node);
			return next;
		});

	const q = query.trim().toLowerCase();
	const rows: React.ReactNode[] = [];
	const visit = (nodes: ElementNode[], base: Path | null, depth: number, hiddenParent: boolean) => {
		nodes.forEach((node, index) => {
			const path = childPath(base, index);
			const kids = elements(node.children);
			const open = q ? true : !collapsed.has(path);
			const subtreeMatches = (candidate: ElementNode): boolean => layerMatchesQuery(candidate, q) || elements(candidate.children).some(subtreeMatches);
			if (q && !subtreeMatches(node)) return;
			const { icon, tone } = layerIcon(node);
			const { text, sub } = layerLabel(node);
			const hidden = node.attributes.some((a) => a.name === "hidden");
			const locked = node.attributes.some((a) => a.name === "locked");
			const mark = target?.path === path ? ` drop-${target.where}` : "";
			const isSelected = selected.includes(path);
			const inSelected = !isSelected && selected.some((s) => path.startsWith(`${s}.`));
			rows.push(
				<div
					key={path}
					data-layer={path}
					className={`layer${isSelected ? " selected" : ""}${inSelected ? " in-selected" : ""}${hover === path ? " hover" : ""}${hidden || hiddenParent ? " is-hidden" : ""}${mark}${depth === 0 ? " top" : ""}`}
					style={{ paddingLeft: 4 + depth * 14 }}
					draggable={node.tag !== "Section"}
					onClick={(e) => {
						if (e.shiftKey || e.metaKey) toggleSelect(path);
						else select(path);
					}}
					onDoubleClick={() => setState({ menu: null })}
					onContextMenu={(e) => {
						e.preventDefault();
						if (!getState().selected.includes(path)) select(path);
						setState({ menu: { x: e.clientX, y: e.clientY, items: canvasMenu() } });
					}}
					onMouseEnter={() => setState({ hover: path })}
					onMouseLeave={() => setState({ hover: null })}
					onDragStart={(e) => {
						setDragging(path);
						e.dataTransfer.effectAllowed = "move";
					}}
					onDragEnd={() => {
						setDragging(null);
						setTarget(null);
					}}
					onDragOver={(e) => {
						if (!dragging || path === dragging || path.startsWith(`${dragging}.`)) return;
						e.preventDefault();
						const r = e.currentTarget.getBoundingClientRect();
						const f = (e.clientY - r.top) / r.height;
						const inside = canHaveChildren(node) && f > 0.3 && f < 0.7;
						setTarget({ path, where: inside ? "inside" : f < 0.5 ? "before" : "after" });
					}}
					onDrop={(e) => {
						e.preventDefault();
						onDrop();
					}}
				>
					<button
						type="button"
						className="twisty"
						tabIndex={-1}
						aria-label={open ? "Collapse" : "Expand"}
						onClick={(e) => {
							e.stopPropagation();
							toggleOpen(path, e.altKey);
						}}
					>
						{kids.length > 0 && <Icon name={open ? "ChevronDown" : "ChevronRight"} size={10} />}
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
							onClick={(e) => {
								e.stopPropagation();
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
							onClick={(e) => {
								e.stopPropagation();
								toggleAttribute("hidden", [path]);
							}}
						>
							<Icon name={hidden ? "EyeOff" : "Eye"} size={12} />
						</button>
					</span>
				</div>,
			);
			if (open && kids.length) visit(kids, path, depth + 1, hidden || hiddenParent);
		});
	};
	if (page?.designTree) visit(elements(page.designTree.children), null, 0, false);

	return (
		<section className="layers-section">
			<div className="psec-head">
				<span className="psec-title static">Layers</span>
				<div className="psec-actions">
					<IconButton icon="ListCollapse" title="Collapse all (⌥ + click a twisty folds a subtree)" onClick={() => setCollapsed(new Set(page?.designTree ? elements(page.designTree.children).map((_, i) => String(i)) : []))} />
				</div>
			</div>
			<div className="search">
				<Icon name="Search" size={12} />
				<input aria-label="Search layers" placeholder="Search layers…" value={query} onChange={(e) => setQuery(e.target.value)} />
				{query && <IconButton icon="X" title="Clear the search" onClick={() => setQuery("")} />}
			</div>
			<div className="layer-list" onPointerDown={(e) => e.target === e.currentTarget && select(null)}>
				{rows}
				{q && rows.length === 0 && <p className="hint pad">No layer matches “{query}”.</p>}
				{!q && rows.length === 0 && page && <p className="hint pad">No layers. Press F and drag on the canvas.</p>}
			</div>
		</section>
	);
}

function Assets() {
	const project = useStore((s) => s.project);
	const counts = useMemo(() => instanceCounts(project), [project]);
	const palette = usePalette();
	const selected = useStore((s) => s.selected);
	const [query, setQuery] = useState("");
	const q = query.trim().toLowerCase();
	const byPage = new Map<string, string[]>();
	for (const [name, componentDefinition] of project.components) {
		if (q && !name.toLowerCase().includes(q)) continue;
		byPage.set(componentDefinition.page, [...(byPage.get(componentDefinition.page) ?? []), name].sort());
	}
	const iconNames = useMemo(() => {
		const key = q.replace(/[\s-]/g, "");
		return [...ICONS.keys()].filter((n) => !key || n.toLowerCase().includes(key)).slice(0, q ? 120 : 60);
	}, [q]);
	const canInsert = selected.length === 1 && insertTarget() !== null;
	const dragData = (kind: "component" | "icon", name: string) => (e: React.DragEvent) => {
		e.dataTransfer.setData("application/x-jd", JSON.stringify({ kind, name }));
		e.dataTransfer.effectAllowed = "copy";
	};
	return (
		<div className="assets">
			<div className="search">
				<Icon name="Search" size={12} />
				<input aria-label="Search assets" placeholder="Search components and icons…" value={query} onChange={(e) => setQuery(e.target.value)} />
				{query && <IconButton icon="X" title="Clear the search" onClick={() => setQuery("")} />}
			</div>
			<p className="hint pad-x">{canInsert ? "Click to insert into the selection, or drag onto a frame." : "Drag onto a frame, or select a layer and click."}</p>
			<PanelSection title={`Components · ${project.components.size}`} id="assets-components" actions={<IconButton icon="Plus" title="New component" onClick={newComponent} />}>
				{byPage.size === 0 && <p className="hint">{q ? `No component matches “${query}”.` : "No components yet."}</p>}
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
					{iconNames.map((n) => (
						<button
							key={n}
							type="button"
							title={iconFileName(n)}
							draggable
							onDragStart={dragData("icon", iconFileName(n))}
							disabled={!canInsert}
							onClick={() => insertMarkup(TEMPLATES.icon(iconFileName(n)))}
						>
							<Icon name={n} size={16} />
						</button>
					))}
				</div>
			</PanelSection>
			<PanelSection title={`Text styles · ${project.system.textStyles.length}`} id="assets-type" actions={<IconButton icon="Settings2" title="Open the system page" onClick={openSystem} />}>
				{project.system.textStyles.length === 0 && <p className="hint">No text styles. Add them on the system page.</p>}
				{project.system.textStyles.map((t) => (
					<button key={t.name} type="button" className="list-btn" onClick={() => select(t.path, SYSTEM_PAGE)}>
						<Icon name="Type" size={12} />
						{t.name}
						<span className="muted ellipsis">{t.classes}</span>
					</button>
				))}
			</PanelSection>
			<PanelSection title={`Colors · ${palette.length}`} id="assets-colors">
				<div className="swatch-list">
					{palette.map((t) => (
						<div key={t.name} className="swatch-row" title={t.value}>
							<Swatch color={t.value} />
							<span>{t.name}</span>
						</div>
					))}
				</div>
			</PanelSection>
		</div>
	);
}

export function LeftPanel() {
	const tab = useStore((s) => s.prefs.leftTab);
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
	const page = getState().pages.find((p) => p.name === pageName);
	let best: Path | null = null;
	if (page?.designTree) {
		const visit = (nodes: ElementNode[], base: Path | null) =>
			nodes.forEach((node, i) => {
				const path = childPath(base, i);
				if (node.line <= line && node.endLine >= line) {
					best = path;
					visit(elements(node.children), path);
				}
			});
		visit(elements(page.designTree.children), null);
	}
	select(best, pageName);
}


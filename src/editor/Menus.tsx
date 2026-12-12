/** Context menu, main menu, modal dialogs, command palette, shortcut list and toast. */
import { useEffect, useMemo, useRef, useState } from "react";
import { isComponentTag } from "../core/parse";
import { SYSTEM_PAGE } from "../core/tokens";
import { FRAME_PRESETS, addFrame, insertComponent, insertTarget, pageNode } from "./actions";
import { COMMANDS, type Command, command, keyLabel } from "./commands";
import { importSystem } from "./system";
import { type MenuItem, type Modal, getState, select, setState, useStore } from "./store";
import { Icon } from "./ui";

/** The menu item of a command, with its first key, its enabled state and, for a view toggle, its check mark. */
export function commandItem(id: string, label?: string): MenuItem {
	const found = command(id);
	const checked = PREF_CHECKS[id]?.();
	return { label: label ?? found.label, shortcut: keyLabel(found.keys?.[0]), run: found.run, disabled: found.enabled ? !found.enabled() : false, checked };
}

const PREF_CHECKS: Record<string, () => boolean> = {
	"view.rulers": () => getState().prefs.rulers,
	"view.pixelGrid": () => getState().prefs.pixelGrid,
	"view.layoutGrids": () => getState().prefs.layoutGrids,
	"view.dotGrid": () => getState().prefs.dotGrid,
	"view.snap": () => getState().prefs.snap,
	"view.left": () => getState().prefs.showLeft,
	"view.right": () => getState().prefs.showRight,
	"view.source": () => getState().prefs.showSource,
};

export function canvasMenu(): MenuItem[] {
	const { selected, selection, page } = getState();
	if (selected.length === 0) {
		return [
			commandItem("edit.paste", "Paste here"),
			"separator",
			...(page === SYSTEM_PAGE ? [] : [commandItem("insert.frame", "Add desktop frame"), commandItem("insert.mobile", "Add mobile frame"), commandItem("insert.section", "Add section"), "separator" as const]),
			commandItem("edit.selectAll"),
			commandItem("view.fit"),
			"separator",
			commandItem("view.rulers"),
			commandItem("view.layoutGrids"),
			commandItem("view.dotGrid"),
			commandItem("view.snap"),
		];
	}
	const node = pageNode(selection);
	const instance = node && isComponentTag(node.tag) && getState().project.components.has(node.tag);
	return [
		commandItem("edit.copy"),
		commandItem("edit.cut"),
		commandItem("edit.paste", "Paste here"),
		commandItem("edit.duplicate"),
		commandItem("edit.delete"),
		"separator",
		commandItem("edit.copyCode"),
		commandItem("edit.selectParent"),
		commandItem("edit.selectChildren"),
		"separator",
		commandItem("object.group"),
		commandItem("object.ungroup"),
		commandItem("object.autoLayout"),
		commandItem("object.component"),
		...(instance ? [commandItem("object.main")] : []),
		"separator",
		commandItem("object.forward"),
		commandItem("object.backward"),
		"separator",
		commandItem("object.hide"),
		commandItem("object.lock"),
		commandItem("object.rename"),
		"separator",
		commandItem("view.fitSelection"),
		commandItem("view.play", "Play from here"),
	];
}

export function mainMenu(): MenuItem[] {
	const group = (name: Command["group"]) => COMMANDS.filter((entry) => entry.group === name).map((entry) => commandItem(entry.id));
	return [
		{ label: "Page", items: [...group("Page"), "separator", { label: "Import variables from the project CSS", run: importSystem }] },
		{ label: "Edit", items: group("Edit") },
		{ label: "View", items: group("View") },
		{ label: "Object", items: group("Object") },
		{ label: "Insert", items: [...group("Insert"), "separator", ...FRAME_PRESETS.map((preset) => ({ label: `${preset.label} ${preset.w} × ${preset.h}`, run: () => addFrame(preset) }))] },
		{ label: "Align", items: group("Align") },
		{ label: "Tools", items: group("Tools") },
		"separator",
		...group("Help"),
	];
}

function MenuList({ items, x, y, onDone }: { items: MenuItem[]; x: number; y: number; onDone: () => void }) {
	const ref = useRef<HTMLDivElement>(null);
	const [open, setOpen] = useState<number | null>(null);
	const [pos, setPos] = useState({ x, y });
	useEffect(() => {
		const el = ref.current;
		if (!el) return;
		const rect = el.getBoundingClientRect();
		setPos({ x: Math.min(x, window.innerWidth - rect.width - 6), y: Math.max(6, Math.min(y, window.innerHeight - rect.height - 6)) });
	}, [x, y]);
	return (
		<div ref={ref} className="menu" style={{ left: pos.x, top: pos.y }} role="menu">
			{items.map((entry, index) => {
				if (entry === "separator") return <div key={index} className="menu-sep" />;
				const sub = entry.items;
				return (
					<div key={index} className="menu-item-wrap" onPointerEnter={() => setOpen(sub ? index : null)}>
						<button
							type="button"
							role="menuitem"
							className={`menu-item${entry.danger ? " danger" : ""}${open === index ? " open" : ""}`}
							disabled={entry.disabled}
							onClick={() => {
								if (sub) return setOpen(index);
								onDone();
								entry.run?.();
							}}
						>
							<span className="menu-check">{entry.checked ? <Icon name="Check" size={12} /> : null}</span>
							<span className="menu-label">{entry.label}</span>
							{entry.shortcut && <span className="menu-key">{entry.shortcut}</span>}
							{sub && <Icon name="ChevronRight" size={12} />}
						</button>
						{sub && open === index && <SubMenu items={sub} onDone={onDone} />}
					</div>
				);
			})}
		</div>
	);
}

function SubMenu({ items, onDone }: { items: MenuItem[]; onDone: () => void }) {
	const ref = useRef<HTMLSpanElement>(null);
	const [at, setAt] = useState<{ x: number; y: number } | null>(null);
	useEffect(() => {
		const rect = ref.current?.parentElement?.getBoundingClientRect();
		if (rect) setAt({ x: rect.right - 2, y: rect.top - 4 });
	}, []);
	return <span ref={ref}>{at && <MenuList items={items} x={at.x} y={at.y} onDone={onDone} />}</span>;
}

export function ContextMenu() {
	const menu = useStore((state) => state.menu);
	useEffect(() => {
		if (!menu) return;
		const close = (event: PointerEvent) => {
			if (!(event.target instanceof Element && event.target.closest(".menu"))) setState({ menu: null });
		};
		const key = (event: KeyboardEvent) => event.key === "Escape" && setState({ menu: null });
		window.addEventListener("pointerdown", close, true);
		window.addEventListener("keydown", key, true);
		return () => {
			window.removeEventListener("pointerdown", close, true);
			window.removeEventListener("keydown", key, true);
		};
	}, [menu]);
	if (!menu) return null;
	return <MenuList items={menu.items} x={menu.x} y={menu.y} onDone={() => setState({ menu: null })} />;
}

let modalCount = 0;
const modalKeys = new WeakMap<object, number>();

export function ModalHost() {
	const modal = useStore((state) => state.modal);
	if (!modal) return null;
	if (!modalKeys.has(modal)) modalKeys.set(modal, ++modalCount);
	return <ModalDialog key={modalKeys.get(modal)} modal={modal} />;
}

function ModalDialog({ modal }: { modal: Modal }) {
	const [value, setValue] = useState(modal.kind === "prompt" ? modal.value : "");
	const [error, setError] = useState<string | null>(null);
	const close = () => setState({ modal: null });
	const submit = () => {
		if (modal.kind === "confirm") {
			close();
			modal.onSubmit();
			return;
		}
		const message = modal.onSubmit(value.trim());
		if (message) setError(message);
		else close();
	};
	return (
		<div className="modal-backdrop" onPointerDown={(event) => event.target === event.currentTarget && close()}>
			<form
				className="modal"
				onSubmit={(event) => {
					event.preventDefault();
					submit();
				}}
				onKeyDown={(event) => {
					if (event.key === "Escape") close();
					event.stopPropagation();
				}}
			>
				<div className="modal-title">{modal.title}</div>
				{modal.kind === "prompt" ? (
					<label className="modal-field">
						<span>{modal.label}</span>
						<input
							className="input"
							autoFocus
							value={value}
							placeholder={modal.placeholder ? `${modal.placeholder}…` : undefined}
							onFocus={(event) => event.currentTarget.select()}
							onChange={(event) => {
								setValue(event.target.value);
								setError(null);
							}}
						/>
						{error && <span className="modal-error">{error}</span>}
					</label>
				) : (
					<p className="modal-message">{modal.message}</p>
				)}
				<div className="modal-actions">
					<button type="button" className="btn" onClick={close}>
						Cancel
					</button>
					<button type="submit" className={`btn ${modal.kind === "confirm" && modal.danger ? "danger" : "primary"}`} autoFocus={modal.kind === "confirm"}>
						{modal.submit}
					</button>
				</div>
			</form>
		</div>
	);
}

type PaletteEntry = { id: string; label: string; hint: string; keys?: string; run: () => void };

export function CommandPalette() {
	const open = useStore((state) => state.palette);
	const project = useStore((state) => state.project);
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(0);
	useEffect(() => {
		if (open) {
			setQuery("");
			setActive(0);
		}
	}, [open]);
	const entries = useMemo<PaletteEntry[]>(() => {
		if (!open) return [];
		const list: PaletteEntry[] = COMMANDS.filter((command) => !command.enabled || command.enabled()).map((command) => ({ id: command.id, label: command.label, hint: command.group, keys: keyLabel(command.keys?.[0]), run: command.run }));
		for (const candidatePage of project.pages) {
			list.push({ id: `page:${candidatePage.name}`, label: candidatePage.name, hint: "Open page", run: () => select(null, candidatePage.name) });
			for (const candidateFrame of candidatePage.frames) list.push({ id: `frame:${candidatePage.name}#${candidateFrame.id}`, label: candidateFrame.name, hint: `Frame in ${candidatePage.name}`, run: () => select(candidateFrame.path, candidatePage.name) });
		}
		if (insertTarget()) {
			for (const name of project.components.keys()) list.push({ id: `insert:${name}`, label: name, hint: "Insert component", run: () => insertComponent(name) });
		}
		return list;
	}, [open, project]);
	const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
	const filtered = entries.filter((paletteEntry) => {
		const text = `${paletteEntry.label} ${paletteEntry.hint}`.toLowerCase();
		return words.every((word) => text.includes(word));
	});
	if (!open) return null;
	const close = () => setState({ palette: false });
	const run = (entry: PaletteEntry | undefined) => {
		if (!entry) return;
		close();
		entry.run();
	};
	return (
		<div className="modal-backdrop top" onPointerDown={(event) => event.target === event.currentTarget && close()}>
			<div className="palette">
				<div className="palette-search">
					<Icon name="Search" />
					<input
						autoFocus
						aria-label="Search commands, pages, frames and components"
						placeholder="Search commands, pages, frames and components…"
						value={query}
						onChange={(event) => {
							setQuery(event.target.value);
							setActive(0);
						}}
						onKeyDown={(event) => {
							event.stopPropagation();
							if (event.key === "Escape") close();
							if (event.key === "ArrowDown") {
								event.preventDefault();
								setActive((activeIndex) => Math.min(filtered.length - 1, activeIndex + 1));
							}
							if (event.key === "ArrowUp") {
								event.preventDefault();
								setActive((activeIndex) => Math.max(0, activeIndex - 1));
							}
							if (event.key === "Enter") run(filtered[active]);
						}}
					/>
				</div>
				<div className="palette-list">
					{filtered.length === 0 && <div className="palette-empty">Nothing matches “{query}”.</div>}
					{filtered.slice(0, 60).map((paletteEntry, index) => (
						<button
							key={paletteEntry.id}
							type="button"
							className={`palette-item${index === active ? " active" : ""}`}
							onPointerEnter={() => setActive(index)}
							onClick={() => run(paletteEntry)}
							ref={index === active ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
						>
							<span>{paletteEntry.label}</span>
							<span className="palette-hint">{paletteEntry.hint}</span>
							{paletteEntry.keys && <span className="menu-key">{paletteEntry.keys}</span>}
						</button>
					))}
				</div>
			</div>
		</div>
	);
}

export function Shortcuts() {
	const open = useStore((state) => state.shortcuts);
	if (!open) return null;
	const groups = [...new Set(COMMANDS.map((command) => command.group))];
	const close = () => setState({ shortcuts: false });
	const extra: [string, string][] = [
		["Pan", "Space + drag, or scroll"],
		["Zoom", "⌘ + scroll, or pinch"],
		["Nudge, or reorder in flow", "Arrows, ⇧ for 10"],
		["Measure distance", "Hold ⌥ and point"],
		["Duplicate while dragging", "⌥ + drag"],
		["Pick the deepest layer", "⌘ + click"],
		["Edit text, or go one level deeper", "Double-click"],
		["Add to the selection", "⇧ + click, or drag on empty canvas"],
		["Keep proportions, or move on one axis", "⇧ while dragging"],
		["Drag without snapping", "⌘ while dragging"],
	];
	return (
		<div className="modal-backdrop" onPointerDown={(event) => event.target === event.currentTarget && close()} onKeyDown={(event) => event.key === "Escape" && close()}>
			<div className="shortcuts" tabIndex={-1} ref={(el) => el?.focus()}>
				<div className="shortcuts-head">
					<span className="modal-title">Keyboard shortcuts</span>
					<button type="button" className="icon-btn" onClick={close} aria-label="Close">
						<Icon name="X" />
					</button>
				</div>
				<div className="shortcuts-grid">
					<div className="shortcut-group">
						<div className="shortcut-title">Canvas</div>
						{extra.map(([label, keys]) => (
							<div key={label} className="shortcut">
								<span>{label}</span>
								<span className="menu-key">{keys}</span>
							</div>
						))}
					</div>
					{groups.map((groupName) => (
						<div key={groupName} className="shortcut-group">
							<div className="shortcut-title">{groupName}</div>
							{COMMANDS.filter((command) => command.group === groupName && command.keys).map((command) => (
								<div key={command.id} className="shortcut">
									<span>{command.label}</span>
									<span className="menu-key">{command.keys?.map(keyLabel).join("  ")}</span>
								</div>
							))}
						</div>
					))}
				</div>
			</div>
		</div>
	);
}

export function Toast() {
	const toast = useStore((state) => state.toast);
	if (!toast) return null;
	return (
		<div className={`toast ${toast.tone}`} role="status">
			{toast.tone === "error" && <Icon name="CircleAlert" />}
			{toast.text}
		</div>
	);
}

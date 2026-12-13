/** Every editor command, with its keys. The keyboard, the menus and the command palette all read this list. */
import { getDefaultStore } from "jotai";
import { nodeSource } from "../core/edit";
import { isComponentTag } from "../core/parse";
import { isLibraryPage } from "../core/project";
import { SYSTEM_PAGE } from "../core/tokens";
import {
	FRAME_PRESETS,
	addFrame,
	addSection,
	alignSelection,
	copySelection,
	createComponentFromSelection,
	cutSelection,
	deleteSelection,
	distributeSelection,
	duplicateSelection,
	fitView,
	goToMainComponent,
	groupSelection,
	newComponent,
	pageNode,
	paste,
	renameSelection,
	selectAll,
	selectChildren,
	selectParent,
	selectSibling,
	selectionBounds,
	shiftSelection,
	startPlay,
	toggleAttribute,
	ungroupSelection,
	wrapSelectionInFlex,
	zoomBy,
	zoomTo,
} from "./actions";
import { deletePage, duplicatePage, newPage, renamePage } from "./pages";
import { redo, undo } from "./page-edits";
import { type Prefs, prefsAtom, setPrefs } from "./prefs.atoms";
import { currentPageAtom, pageNameAtom, primarySelectionAtom, projectAtom, selectedPathsAtom } from "./project.atoms";
import { paletteOpenAtom, problemsOpenAtom, setTool, shortcutsOpenAtom, toast, toastFailure } from "./ui.atoms";

export type Command = {
	id: string;
	label: string;
	group: "Tools" | "Edit" | "Object" | "Insert" | "View" | "Align" | "Page" | "Help";
	/** Keys like "shift+mod+z": modifiers in the order alt, ctrl, shift, mod. */
	keys?: string[];
	run: () => void;
	enabled?: () => boolean;
	/** Menus show a check when it returns true. */
	checked?: () => boolean;
	/** Copy, cut and paste run from the browser's clipboard events, so the key only shows in menus. */
	native?: boolean;
};

const store = getDefaultStore();
const hasSelection = () => store.get(selectedPathsAtom).length > 0;
const single = () => store.get(selectedPathsAtom).length === 1;
const notSystem = () => store.get(pageNameAtom) !== SYSTEM_PAGE;
const notLibrary = () => !isLibraryPage(store.get(pageNameAtom));
type BooleanPref = { [Key in keyof Prefs]: Prefs[Key] extends boolean ? Key : never }[keyof Prefs];

/** The run and checked of a command that turns a pref on or off. With a toast label, the change also shows in a toast. */
const togglePref = (key: BooleanPref, toastLabel?: string) => ({
	run: () => {
		const on = !store.get(prefsAtom)[key];
		setPrefs({ [key]: on });
		if (toastLabel) toast(`${toastLabel} ${on ? "on" : "off"}`);
	},
	checked: () => store.get(prefsAtom)[key],
});

export const COMMANDS: Command[] = [
	{ id: "tool.move", label: "Move", group: "Tools", keys: ["v"], run: () => setTool("move") },
	{ id: "tool.hand", label: "Hand", group: "Tools", keys: ["h"], run: () => setTool("hand") },
	{ id: "tool.frame", label: "Frame", group: "Tools", keys: ["f", "a"], run: () => setTool("frame"), enabled: notSystem },
	{ id: "tool.section", label: "Section", group: "Tools", keys: ["shift+s"], run: () => setTool("section"), enabled: notSystem },
	{ id: "tool.rect", label: "Rectangle", group: "Tools", keys: ["r"], run: () => setTool("rect"), enabled: notSystem },
	{ id: "tool.text", label: "Text", group: "Tools", keys: ["t"], run: () => setTool("text"), enabled: notSystem },
	{ id: "tool.comment", label: "Comment", group: "Tools", keys: ["c"], run: () => setTool("comment") },

	{ id: "edit.undo", label: "Undo", group: "Edit", keys: ["mod+z"], run: undo },
	{ id: "edit.redo", label: "Redo", group: "Edit", keys: ["shift+mod+z", "mod+y"], run: redo },
	{ id: "edit.copy", label: "Copy", group: "Edit", keys: ["mod+c"], native: true, run: copySelection, enabled: hasSelection },
	{ id: "edit.cut", label: "Cut", group: "Edit", keys: ["mod+x"], native: true, run: cutSelection, enabled: hasSelection },
	{ id: "edit.paste", label: "Paste", group: "Edit", keys: ["mod+v"], native: true, run: () => paste() },
	{ id: "edit.duplicate", label: "Duplicate", group: "Edit", keys: ["mod+d"], run: duplicateSelection, enabled: hasSelection },
	{ id: "edit.delete", label: "Delete", group: "Edit", keys: ["backspace", "delete"], run: deleteSelection, enabled: hasSelection },
	{ id: "edit.selectAll", label: "Select all", group: "Edit", keys: ["mod+a"], run: selectAll },
	{ id: "edit.selectChildren", label: "Select children", group: "Edit", keys: ["enter"], run: selectChildren, enabled: single },
	{ id: "edit.selectParent", label: "Select parent", group: "Edit", keys: ["shift+enter", "\\"], run: selectParent, enabled: single },
	{ id: "edit.next", label: "Select next sibling", group: "Edit", keys: ["tab"], run: () => selectSibling(1), enabled: single },
	{ id: "edit.previous", label: "Select previous sibling", group: "Edit", keys: ["shift+tab"], run: () => selectSibling(-1), enabled: single },
	{
		id: "edit.copyCode",
		label: "Copy as code",
		group: "Edit",
		keys: ["shift+mod+c"],
		enabled: single,
		run: () => {
			const page = store.get(currentPageAtom);
			const selection = store.get(primarySelectionAtom);
			if (!page || !selection) return;
			navigator.clipboard.writeText(nodeSource(page.text, selection)).then(() => toast("Copied the markup"), toastFailure);
		},
	},

	{ id: "object.rename", label: "Rename", group: "Object", keys: ["mod+r"], run: renameSelection, enabled: single },
	{ id: "object.group", label: "Group selection", group: "Object", keys: ["mod+g"], run: groupSelection, enabled: hasSelection },
	{ id: "object.ungroup", label: "Ungroup", group: "Object", keys: ["shift+mod+g"], run: ungroupSelection, enabled: single },
	{ id: "object.autoLayout", label: "Wrap in flex", group: "Object", keys: ["shift+a"], run: wrapSelectionInFlex, enabled: hasSelection },
	{ id: "object.component", label: "Create component", group: "Object", keys: ["alt+mod+k"], run: createComponentFromSelection, enabled: single },
	{
		id: "object.main",
		label: "Go to main component",
		group: "Object",
		run: goToMainComponent,
		enabled: () => {
			const node = pageNode(store.get(primarySelectionAtom));
			return !!node && isComponentTag(node.tag) && store.get(projectAtom).components.has(node.tag);
		},
	},
	{ id: "object.forward", label: "Bring forward", group: "Object", keys: ["mod+]"], run: () => shiftSelection(1), enabled: single },
	{ id: "object.backward", label: "Send backward", group: "Object", keys: ["mod+["], run: () => shiftSelection(-1), enabled: single },
	{ id: "object.hide", label: "Show / hide", group: "Object", keys: ["shift+mod+h"], run: () => toggleAttribute("hidden"), enabled: hasSelection },
	{ id: "object.lock", label: "Lock / unlock", group: "Object", keys: ["shift+mod+l"], run: () => toggleAttribute("locked"), enabled: hasSelection },

	{ id: "insert.frame", label: "Desktop frame", group: "Insert", run: () => addFrame(FRAME_PRESETS[0]), enabled: notSystem },
	{ id: "insert.mobile", label: "Mobile frame", group: "Insert", run: () => addFrame(FRAME_PRESETS[3]), enabled: notSystem },
	{ id: "insert.section", label: "Section", group: "Insert", run: () => addSection(), enabled: notSystem },
	{ id: "insert.component", label: "New component", group: "Insert", run: newComponent },

	{ id: "align.left", label: "Align left", group: "Align", keys: ["alt+a"], run: () => alignSelection("left") },
	{ id: "align.hcenter", label: "Align horizontal centers", group: "Align", keys: ["alt+h"], run: () => alignSelection("hcenter") },
	{ id: "align.right", label: "Align right", group: "Align", keys: ["alt+d"], run: () => alignSelection("right") },
	{ id: "align.top", label: "Align top", group: "Align", keys: ["alt+w"], run: () => alignSelection("top") },
	{ id: "align.vcenter", label: "Align vertical centers", group: "Align", keys: ["alt+v"], run: () => alignSelection("vcenter") },
	{ id: "align.bottom", label: "Align bottom", group: "Align", keys: ["alt+s"], run: () => alignSelection("bottom") },
	{ id: "align.distributeX", label: "Distribute horizontal spacing", group: "Align", keys: ["alt+shift+h"], run: () => distributeSelection("x") },
	{ id: "align.distributeY", label: "Distribute vertical spacing", group: "Align", keys: ["alt+shift+v"], run: () => distributeSelection("y") },

	{ id: "view.zoomIn", label: "Zoom in", group: "View", keys: ["mod+=", "="], run: () => zoomBy(2) },
	{ id: "view.zoomOut", label: "Zoom out", group: "View", keys: ["mod+-", "-"], run: () => zoomBy(0.5) },
	{ id: "view.zoom100", label: "Zoom to 100%", group: "View", keys: ["shift+0"], run: () => zoomTo(1) },
	{ id: "view.fit", label: "Zoom to fit", group: "View", keys: ["shift+1"], run: () => fitView() },
	{ id: "view.fitSelection", label: "Zoom to selection", group: "View", keys: ["shift+2"], run: () => fitView(selectionBounds()), enabled: hasSelection },
	{ id: "view.rulers", label: "Rulers", group: "View", keys: ["shift+r"], ...togglePref("rulers", "Rulers") },
	{ id: "view.pixelGrid", label: "Pixel grid", group: "View", keys: ["shift+'"], ...togglePref("pixelGrid", "Pixel grid") },
	{ id: "view.layoutGrids", label: "Layout grids", group: "View", keys: ["ctrl+g"], ...togglePref("layoutGrids", "Layout grids") },
	{ id: "view.dotGrid", label: "Dot grid", group: "View", ...togglePref("dotGrid", "Dot grid") },
	{ id: "view.snap", label: "Snap to objects", group: "View", ...togglePref("snap", "Snapping") },
	{
		id: "view.ui",
		label: "Show / hide UI",
		group: "View",
		keys: ["mod+\\"],
		run: () => {
			const { showLeft, showRight } = store.get(prefsAtom);
			const show = !(showLeft || showRight);
			setPrefs({ showLeft: show, showRight: show });
		},
	},
	{ id: "view.left", label: "Left panel", group: "View", keys: ["alt+mod+1"], ...togglePref("showLeft") },
	{ id: "view.right", label: "Right panel", group: "View", keys: ["alt+mod+2"], ...togglePref("showRight") },
	{ id: "view.problems", label: "Problems", group: "View", keys: ["shift+mod+m"], run: () => store.set(problemsOpenAtom, (open) => !open) },
	{ id: "view.play", label: "Play prototype", group: "View", keys: ["p"], run: startPlay },

	{ id: "page.new", label: "New page", group: "Page", run: newPage },
	{ id: "page.rename", label: "Rename this page", group: "Page", run: () => renamePage(store.get(pageNameAtom)), enabled: notLibrary },
	{ id: "page.duplicate", label: "Duplicate this page", group: "Page", run: () => duplicatePage(store.get(pageNameAtom)), enabled: notLibrary },
	{ id: "page.delete", label: "Delete this page", group: "Page", run: () => deletePage(store.get(pageNameAtom)), enabled: notLibrary },

	{ id: "help.palette", label: "Search commands", group: "Help", keys: ["mod+k", "mod+/"], run: () => store.set(paletteOpenAtom, true) },
	{ id: "help.shortcuts", label: "Keyboard shortcuts", group: "Help", keys: ["shift+mod+/", "ctrl+shift+/"], run: () => store.set(shortcutsOpenAtom, true) },
];

export function command(id: string): Command {
	const found = COMMANDS.find((command) => command.id === id);
	if (!found) throw new Error(`no command ${id}`);
	return found;
}

const CODE_KEYS: Record<string, string> = {
	Backspace: "backspace",
	Delete: "delete",
	Enter: "enter",
	Tab: "tab",
	Escape: "escape",
	Backslash: "\\",
	BracketLeft: "[",
	BracketRight: "]",
	Equal: "=",
	Minus: "-",
	Slash: "/",
	Quote: "'",
	NumpadAdd: "=",
	NumpadSubtract: "-",
};

/** The key string of a keyboard event, in the format of `Command.keys`. */
export function eventKey(event: KeyboardEvent): string {
	let key = CODE_KEYS[event.code];
	if (!key && event.code.startsWith("Key")) key = event.code.slice(3).toLowerCase();
	if (!key && event.code.startsWith("Digit")) key = event.code.slice(5);
	if (!key) key = event.key.toLowerCase();
	const mod = isMac ? event.metaKey : event.ctrlKey;
	const ctrl = isMac && event.ctrlKey;
	return `${event.altKey ? "alt+" : ""}${ctrl ? "ctrl+" : ""}${event.shiftKey ? "shift+" : ""}${mod ? "mod+" : ""}${key}`;
}

const isMac = typeof navigator !== "undefined" && /Mac/.test(navigator.platform);

const SYMBOLS: Record<string, string> = { alt: "⌥", ctrl: "⌃", shift: "⇧", mod: isMac ? "⌘" : "Ctrl+", backspace: "⌫", delete: "⌦", enter: "↵", tab: "⇥", escape: "Esc" };

export function keyLabel(keys: string | undefined): string {
	if (!keys) return "";
	return keys
		.split("+")
		.map((part) => SYMBOLS[part] ?? part.toUpperCase())
		.join("");
}

export function commandFor(key: string): Command | undefined {
	return COMMANDS.find((command) => !command.native && command.keys?.includes(key));
}

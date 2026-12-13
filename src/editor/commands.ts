import { getDefaultStore } from "jotai";
import { unindentedNodeMarkup } from "../core/edit";
import { isLibraryPage } from "../core/project";
import { SYSTEM_PAGE } from "../core/tokens";
import {
	deleteSelection,
	duplicateSelection,
	groupSelection,
	nodeAtPath,
	renameSelection,
	selectAll,
	selectChildren,
	selectParent,
	selectSibling,
	shiftSelection,
	toggleAttribute,
	ungroupSelection,
	wrapSelectionInFlex,
} from "./actions";
import { alignSelection, distributeSelection } from "./align-actions";
import { copySelection, cutSelection, paste } from "./clipboard-actions";
import { createComponentFromSelection, goToMainComponent, isComponentInstance, newComponent } from "./component-actions";
import { DESKTOP_PRESET, MOBILE_PRESET, addFrame, addSection } from "./insert-actions";
import { deletePage, duplicatePage, newPage, renamePage } from "./pages";
import { redo, undo } from "./page-edits";
import { type BooleanPreference, preferencesAtom, setPreferences } from "./prefs.atoms";
import { currentPageAtom, pageNameAtom, primarySelectionAtom, selectedPathsAtom } from "./project.atoms";
import { paletteOpenAtom, problemsOpenAtom, setTool, shortcutsOpenAtom, toast, toastFailure } from "./ui.atoms";
import { fitSelection, fitView, startPlay, zoomBy, zoomTo } from "./view-actions";

export type Command = {
	id: string;
	label: string;
	group: "Tools" | "Edit" | "Object" | "Insert" | "View" | "Align" | "Page" | "Help";
	/** Keys like "shift+mod+z": modifiers in the order alt, ctrl, shift, mod. */
	keys?: readonly string[];
	run: () => void;
	enabled?: () => boolean;
	checked?: () => boolean;
	/** The keyboard handler skips the command, so its keys only show in menus. */
	firedByClipboardEvent?: boolean;
};

export type CommandId = (typeof COMMAND_LIST)[number]["id"];

const store = getDefaultStore();
const hasSelection = () => store.get(selectedPathsAtom).length > 0;
const hasOneSelected = () => store.get(selectedPathsAtom).length === 1;
const isNotSystemPage = () => store.get(pageNameAtom) !== SYSTEM_PAGE;
const isNotLibraryPage = () => {
	const pageName = store.get(pageNameAtom);
	return !isLibraryPage(pageName);
};

/** With a toast label, the change also shows in a toast. */
const preferenceToggleCommand = (key: BooleanPreference, toastLabel?: string) => ({
	run: () => {
		const on = !store.get(preferencesAtom)[key];
		setPreferences({ [key]: on });
		if (toastLabel) toast(`${toastLabel} ${on ? "on" : "off"}`);
	},
	checked: () => store.get(preferencesAtom)[key],
});

const withShownPage = (run: (pageName: string) => void) => () => {
	const pageName = store.get(pageNameAtom);
	run(pageName);
};

const COMMAND_LIST = [
	{ id: "tool.move", label: "Move", group: "Tools", keys: ["v"], run: () => setTool("move") },
	{ id: "tool.hand", label: "Hand", group: "Tools", keys: ["h"], run: () => setTool("hand") },
	{ id: "tool.frame", label: "Frame", group: "Tools", keys: ["f", "a"], run: () => setTool("frame"), enabled: isNotSystemPage },
	{ id: "tool.section", label: "Section", group: "Tools", keys: ["shift+s"], run: () => setTool("section"), enabled: isNotSystemPage },
	{ id: "tool.rect", label: "Rectangle", group: "Tools", keys: ["r"], run: () => setTool("rect"), enabled: isNotSystemPage },
	{ id: "tool.text", label: "Text", group: "Tools", keys: ["t"], run: () => setTool("text"), enabled: isNotSystemPage },
	{ id: "tool.comment", label: "Comment", group: "Tools", keys: ["c"], run: () => setTool("comment") },

	{ id: "edit.undo", label: "Undo", group: "Edit", keys: ["mod+z"], run: undo },
	{ id: "edit.redo", label: "Redo", group: "Edit", keys: ["shift+mod+z", "mod+y"], run: redo },
	{ id: "edit.copy", label: "Copy", group: "Edit", keys: ["mod+c"], firedByClipboardEvent: true, run: copySelection, enabled: hasSelection },
	{ id: "edit.cut", label: "Cut", group: "Edit", keys: ["mod+x"], firedByClipboardEvent: true, run: cutSelection, enabled: hasSelection },
	{ id: "edit.paste", label: "Paste", group: "Edit", keys: ["mod+v"], firedByClipboardEvent: true, run: () => paste() },
	{ id: "edit.duplicate", label: "Duplicate", group: "Edit", keys: ["mod+d"], run: duplicateSelection, enabled: hasSelection },
	{ id: "edit.delete", label: "Delete", group: "Edit", keys: ["backspace", "delete"], run: deleteSelection, enabled: hasSelection },
	{ id: "edit.selectAll", label: "Select all", group: "Edit", keys: ["mod+a"], run: selectAll },
	{ id: "edit.selectChildren", label: "Select children", group: "Edit", keys: ["enter"], run: selectChildren, enabled: hasOneSelected },
	{ id: "edit.selectParent", label: "Select parent", group: "Edit", keys: ["shift+enter", "\\"], run: selectParent, enabled: hasOneSelected },
	{ id: "edit.next", label: "Select next sibling", group: "Edit", keys: ["tab"], run: () => selectSibling(1), enabled: hasOneSelected },
	{ id: "edit.previous", label: "Select previous sibling", group: "Edit", keys: ["shift+tab"], run: () => selectSibling(-1), enabled: hasOneSelected },
	{
		id: "edit.copyCode",
		label: "Copy as code",
		group: "Edit",
		keys: ["shift+mod+c"],
		enabled: hasOneSelected,
		run: copySelectionAsCode,
	},

	{ id: "object.rename", label: "Rename", group: "Object", keys: ["mod+r"], run: renameSelection, enabled: hasOneSelected },
	{ id: "object.group", label: "Group selection", group: "Object", keys: ["mod+g"], run: groupSelection, enabled: hasSelection },
	{ id: "object.ungroup", label: "Ungroup", group: "Object", keys: ["shift+mod+g"], run: ungroupSelection, enabled: hasOneSelected },
	{ id: "object.autoLayout", label: "Wrap in flex", group: "Object", keys: ["shift+a"], run: wrapSelectionInFlex, enabled: hasSelection },
	{ id: "object.component", label: "Create component", group: "Object", keys: ["alt+mod+k"], run: createComponentFromSelection, enabled: hasOneSelected },
	{
		id: "object.main",
		label: "Go to main component",
		group: "Object",
		run: goToMainComponent,
		enabled: () => {
			const selection = store.get(primarySelectionAtom);
			const node = nodeAtPath(selection);
			return isComponentInstance(node);
		},
	},
	{ id: "object.forward", label: "Bring forward", group: "Object", keys: ["mod+]"], run: () => shiftSelection(1), enabled: hasOneSelected },
	{ id: "object.backward", label: "Send backward", group: "Object", keys: ["mod+["], run: () => shiftSelection(-1), enabled: hasOneSelected },
	{ id: "object.hide", label: "Show / hide", group: "Object", keys: ["shift+mod+h"], run: () => toggleAttribute("hidden"), enabled: hasSelection },
	{ id: "object.lock", label: "Lock / unlock", group: "Object", keys: ["shift+mod+l"], run: () => toggleAttribute("locked"), enabled: hasSelection },

	{ id: "insert.frame", label: "Desktop frame", group: "Insert", run: () => addFrame(DESKTOP_PRESET), enabled: isNotSystemPage },
	{ id: "insert.mobile", label: "Mobile frame", group: "Insert", run: () => addFrame(MOBILE_PRESET), enabled: isNotSystemPage },
	{ id: "insert.section", label: "Section", group: "Insert", run: () => addSection(), enabled: isNotSystemPage },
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
	{ id: "view.fitSelection", label: "Zoom to selection", group: "View", keys: ["shift+2"], run: fitSelection, enabled: hasSelection },
	{ id: "view.rulers", label: "Rulers", group: "View", keys: ["shift+r"], ...preferenceToggleCommand("rulers", "Rulers") },
	{ id: "view.pixelGrid", label: "Pixel grid", group: "View", keys: ["shift+'"], ...preferenceToggleCommand("pixelGrid", "Pixel grid") },
	{ id: "view.layoutGrids", label: "Layout grids", group: "View", keys: ["ctrl+g"], ...preferenceToggleCommand("layoutGrids", "Layout grids") },
	{ id: "view.dotGrid", label: "Dot grid", group: "View", ...preferenceToggleCommand("dotGrid", "Dot grid") },
	{ id: "view.snap", label: "Snap to objects", group: "View", ...preferenceToggleCommand("snap", "Snapping") },
	{
		id: "view.ui",
		label: "Show / hide UI",
		group: "View",
		keys: ["mod+\\"],
		run: toggleBothPanels,
	},
	{ id: "view.left", label: "Left panel", group: "View", keys: ["alt+mod+1"], ...preferenceToggleCommand("showLeft") },
	{ id: "view.right", label: "Right panel", group: "View", keys: ["alt+mod+2"], ...preferenceToggleCommand("showRight") },
	{ id: "view.problems", label: "Problems", group: "View", keys: ["shift+mod+m"], run: () => store.set(problemsOpenAtom, (open) => !open) },
	{ id: "view.play", label: "Play prototype", group: "View", keys: ["p"], run: startPlay },

	{ id: "page.new", label: "New page", group: "Page", run: newPage },
	{ id: "page.rename", label: "Rename this page", group: "Page", run: withShownPage(renamePage), enabled: isNotLibraryPage },
	{ id: "page.duplicate", label: "Duplicate this page", group: "Page", run: withShownPage(duplicatePage), enabled: isNotLibraryPage },
	{ id: "page.delete", label: "Delete this page", group: "Page", run: withShownPage(deletePage), enabled: isNotLibraryPage },

	{ id: "help.palette", label: "Search commands", group: "Help", keys: ["mod+k", "mod+/"], run: () => store.set(paletteOpenAtom, true) },
	{ id: "help.shortcuts", label: "Keyboard shortcuts", group: "Help", keys: ["shift+mod+/", "ctrl+shift+/"], run: () => store.set(shortcutsOpenAtom, true) },
] as const satisfies readonly Command[];

export const COMMANDS: readonly Command[] = COMMAND_LIST;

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

const isMac = typeof navigator !== "undefined" && /Mac/.test(navigator.platform);

const SYMBOLS: Record<string, string> = { alt: "⌥", ctrl: "⌃", shift: "⇧", mod: isMac ? "⌘" : "Ctrl+", backspace: "⌫", delete: "⌦", enter: "↵", tab: "⇥", escape: "Esc" };

export function isEnabled(command: Command): boolean {
	return command.enabled ? command.enabled() : true;
}

export function commandById(id: CommandId): Command {
	const matchingCommand = COMMANDS.find((command) => command.id === id);
	if (!matchingCommand) throw new Error(`no command ${id}`);
	return matchingCommand;
}

export function commandForKey(key: string): Command | undefined {
	return COMMANDS.find((command) => !command.firedByClipboardEvent && command.keys?.includes(key));
}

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

export function keyLabel(keys: string | undefined): string {
	if (!keys) return "";
	return keys
		.split("+")
		.map((part) => SYMBOLS[part] ?? part.toUpperCase())
		.join("");
}

function copySelectionAsCode(): void {
	const page = store.get(currentPageAtom);
	const selection = store.get(primarySelectionAtom);
	if (!page || !selection) return;
	const markup = unindentedNodeMarkup(page.text, selection);
	navigator.clipboard.writeText(markup).then(() => toast("Copied the markup"), toastFailure);
}

function toggleBothPanels(): void {
	const { showLeft, showRight } = store.get(preferencesAtom);
	const show = !(showLeft || showRight);
	setPreferences({ showLeft: show, showRight: show });
}

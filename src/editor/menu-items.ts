import { getDefaultStore } from "jotai";
import { SYSTEM_PAGE } from "../core/tokens";
import { nodeAtPath } from "./actions";
import { type Command, type CommandId, COMMANDS, commandById, isEnabled, keyLabel } from "./commands";
import { isComponentInstance } from "./component-actions";
import { FRAME_PRESETS, addFrame } from "./insert-actions";
import { pageNameAtom, primarySelectionAtom, selectedPathsAtom } from "./project.atoms";
import { importSystem } from "./system";
import { type MenuItem, toastFailure } from "./ui.atoms";
import { zoomTo } from "./view-actions";

const store = getDefaultStore();

export function selectionMenu(): MenuItem[] {
	if (store.get(selectedPathsAtom).length === 0) return canvasBackgroundMenu();
	const selection = store.get(primarySelectionAtom);
	const node = nodeAtPath(selection);
	const isInstance = isComponentInstance(node);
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
		...(isInstance ? [commandItem("object.main")] : []),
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
	const groupItems = (groupName: Command["group"]) => COMMANDS.filter((command) => command.group === groupName).map((command) => toMenuItem(command));
	const pageItems = groupItems("Page");
	const insertItems = groupItems("Insert");
	const presetItems = FRAME_PRESETS.map((preset) => ({ label: `${preset.label} ${preset.w} × ${preset.h}`, run: () => addFrame(preset) }));
	return [
		{ label: "Page", items: [...pageItems, "separator", { label: "Import variables from the project CSS", run: () => importSystem().catch(toastFailure) }] },
		{ label: "Edit", items: groupItems("Edit") },
		{ label: "View", items: groupItems("View") },
		{ label: "Object", items: groupItems("Object") },
		{ label: "Insert", items: [...insertItems, "separator", ...presetItems] },
		{ label: "Align", items: groupItems("Align") },
		{ label: "Tools", items: groupItems("Tools") },
		"separator",
		...groupItems("Help"),
	];
}

export function zoomMenu(): MenuItem[] {
	return [
		commandItem("view.zoomIn"),
		commandItem("view.zoomOut"),
		commandItem("view.zoom100"),
		{ label: "Zoom to 50%", run: () => zoomTo(0.5) },
		{ label: "Zoom to 200%", run: () => zoomTo(2) },
		"separator",
		commandItem("view.fit"),
		commandItem("view.fitSelection"),
		"separator",
		commandItem("view.rulers"),
		commandItem("view.pixelGrid"),
		commandItem("view.layoutGrids"),
		commandItem("view.dotGrid"),
		commandItem("view.snap"),
	];
}

function commandItem(id: CommandId, label?: string): MenuItem {
	const command = commandById(id);
	return toMenuItem(command, label);
}

/** With its first key, its enabled state and, for a view toggle, its check mark. */
function toMenuItem(command: Command, label?: string): MenuItem {
	const shortcut = keyLabel(command.keys?.[0]);
	const disabled = !isEnabled(command);
	return { label: label ?? command.label, shortcut, run: command.run, disabled, checked: command.checked?.() };
}

function canvasBackgroundMenu(): MenuItem[] {
	const pageName = store.get(pageNameAtom);
	const insertItems: MenuItem[] = pageName === SYSTEM_PAGE ? [] : [commandItem("insert.frame", "Add desktop frame"), commandItem("insert.mobile", "Add mobile frame"), commandItem("insert.section", "Add section"), "separator"];
	return [
		commandItem("edit.paste", "Paste here"),
		"separator",
		...insertItems,
		commandItem("edit.selectAll"),
		commandItem("view.fit"),
		"separator",
		commandItem("view.rulers"),
		commandItem("view.layoutGrids"),
		commandItem("view.dotGrid"),
		commandItem("view.snap"),
	];
}

import { getDefaultStore, useAtomValue } from "jotai";
import { COMMANDS, keyLabel } from "./commands";
import { shortcutsOpenAtom } from "./ui.atoms";
import { Icon } from "./ui";

const CANVAS_GESTURES: [string, string][] = [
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

export function ShortcutsDialog() {
	const isOpen = useAtomValue(shortcutsOpenAtom);
	if (!isOpen) return null;
	const commandGroups = COMMANDS.map((command) => command.group);
	const uniqueGroups = new Set(commandGroups);
	const groups = [...uniqueGroups].map((groupName) => {
		const commands = COMMANDS.filter((command) => command.group === groupName && command.keys);
		return { groupName, commands };
	});
	const close = () => getDefaultStore().set(shortcutsOpenAtom, false);
	return (
		<div className="modal-backdrop" onPointerDown={(event) => event.target === event.currentTarget && close()} onKeyDown={(event) => event.key === "Escape" && close()}>
			<div className="shortcuts" tabIndex={-1} ref={(element) => element?.focus()}>
				<div className="shortcuts-head">
					<span className="modal-title">Keyboard shortcuts</span>
					<button type="button" className="icon-btn" onClick={close} aria-label="Close">
						<Icon name="X" />
					</button>
				</div>
				<div className="shortcuts-grid">
					<div className="shortcut-group">
						<div className="shortcut-title">Canvas</div>
						{CANVAS_GESTURES.map(([label, keys]) => (
							<div key={label} className="shortcut">
								<span>{label}</span>
								<span className="menu-key">{keys}</span>
							</div>
						))}
					</div>
					{groups.map(({ groupName, commands }) => (
						<div key={groupName} className="shortcut-group">
							<div className="shortcut-title">{groupName}</div>
							{commands.map((command) => (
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

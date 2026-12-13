import { getDefaultStore, useAtomValue } from "jotai";
import { useState } from "react";
import { commandById, isEnabled, keyLabel } from "./commands";
import { canInsertIntoSelection, insertComponent } from "./insert-actions";
import { projectAtom, selectedPathsAtom, pageNameAtom } from "./project.atoms";
import type { ComponentPickerProps, ToolButtonProps, ToolbarTool } from "./toolbar.types";
import { paletteOpenAtom, setTool, toolAtom } from "./ui.atoms";
import { Icon, Popover } from "./ui";
import { SYSTEM_PAGE } from "../core/tokens";

const TOOLS: ToolbarTool[] = [
	{ tool: "move", icon: "MousePointer2", commandId: "tool.move" },
	{ tool: "hand", icon: "Hand", commandId: "tool.hand" },
	{ tool: "frame", icon: "Frame", commandId: "tool.frame" },
	{ tool: "section", icon: "SquareDashed", commandId: "tool.section" },
	{ tool: "rect", icon: "Square", commandId: "tool.rect" },
	{ tool: "text", icon: "Type", commandId: "tool.text" },
	{ tool: "comment", icon: "MessageCircle", commandId: "tool.comment" },
];

export function Toolbar() {
	const tool = useAtomValue(toolAtom);
	const pageName = useAtomValue(pageNameAtom);
	const selectedPaths = useAtomValue(selectedPathsAtom);
	// `canInsert` reads the components of the project, so the toolbar renders again when they change.
	useAtomValue(projectAtom);
	const [anchor, setAnchor] = useState<DOMRect | null>(null);
	const onSystemPage = pageName === SYSTEM_PAGE;
	const canInsert = canInsertIntoSelection(selectedPaths);
	const insertTitle = canInsert ? "Insert a component" : "Select a layer, then insert a component";
	return (
		<div className="toolbar" role="toolbar" aria-label="Tools">
			{TOOLS.map((toolbarTool) => (
				<ToolButton key={toolbarTool.tool} toolbarTool={toolbarTool} isActive={tool === toolbarTool.tool} />
			))}
			<span className="tool-sep" />
			<button type="button" className="tool-btn" title={insertTitle} aria-label="Insert a component" disabled={onSystemPage} onClick={(event) => {
				const buttonRect = event.currentTarget.getBoundingClientRect();
				setAnchor(buttonRect);
			}}>
				<Icon name="Component" size={16} />
			</button>
			<button type="button" className="tool-btn" title="Search commands (⌘K)" aria-label="Search commands" onClick={() => getDefaultStore().set(paletteOpenAtom, true)}>
				<Icon name="Command" size={16} />
			</button>
			{anchor && <ComponentPicker anchor={anchor} canInsert={canInsert} onClose={() => setAnchor(null)} />}
		</div>
	);
}

function ToolButton({ toolbarTool, isActive }: ToolButtonProps) {
	const command = commandById(toolbarTool.commandId);
	const disabled = !isEnabled(command);
	const keyLabels = command.keys?.map(keyLabel).join(" or ");
	const className = `tool-btn${isActive ? " active" : ""}`;
	return (
		<button type="button" className={className} title={`${command.label} (${keyLabels})`} aria-label={command.label} aria-pressed={isActive} disabled={disabled} onClick={() => setTool(toolbarTool.tool)}>
			<Icon name={toolbarTool.icon} size={16} />
		</button>
	);
}

function ComponentPicker({ anchor, canInsert, onClose }: ComponentPickerProps) {
	const project = useAtomValue(projectAtom);
	const [query, setQuery] = useState("");
	const lowerCaseQuery = query.toLowerCase();
	const allComponentNames = [...project.components.keys()].sort();
	const componentNames = allComponentNames.filter((componentName) => {
		const lowerCaseName = componentName.toLowerCase();
		return lowerCaseName.includes(lowerCaseQuery);
	});
	const popoverAnchor = new DOMRect(anchor.left, anchor.top - 330, anchor.width, 0);
	const hasNoMatch = componentNames.length === 0;
	const insert = (componentName: string) => {
		insertComponent(componentName);
		onClose();
	};
	return (
		<Popover anchor={popoverAnchor} onClose={onClose} width={240}>
			<input className="input" autoFocus placeholder="Search components…" aria-label="Search components" value={query} onChange={(event) => setQuery(event.target.value)} />
			<div className="color-list">
				{!canInsert && <p className="hint">Select a frame or a layer first. You can also drag from Assets.</p>}
				{componentNames.map((componentName) => (
					<button key={componentName} type="button" className="color-option" disabled={!canInsert} onClick={() => insert(componentName)}>
						<Icon name="Component" size={12} className="comp" />
						{componentName}
					</button>
				))}
				{hasNoMatch && <p className="hint">No component matches “{query}”.</p>}
			</div>
		</Popover>
	);
}

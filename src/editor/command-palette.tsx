import { getDefaultStore, useAtomValue } from "jotai";
import { useEffect, useMemo, useState } from "react";
import { frameKey } from "../core/frames";
import type { Project } from "../core/project";
import type { PaletteEntry } from "./command-palette.types";
import { COMMANDS, isEnabled, keyLabel } from "./commands";
import { insertComponent, insertTarget } from "./insert-actions";
import { projectAtom, select, showPage } from "./project.atoms";
import { paletteOpenAtom } from "./ui.atoms";
import { Icon } from "./ui";

export function CommandPalette() {
	const isOpen = useAtomValue(paletteOpenAtom);
	const project = useAtomValue(projectAtom);
	const [query, setQuery] = useState("");
	const [activeIndex, setActiveIndex] = useState(0);
	useEffect(() => {
		if (!isOpen) return;
		setQuery("");
		setActiveIndex(0);
	}, [isOpen]);
	const entries = useMemo(() => (isOpen ? paletteEntries(project) : []), [isOpen, project]);
	const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
	const matchingEntries = entries.filter((entry) => {
		const entryText = `${entry.label} ${entry.hint}`.toLowerCase();
		return words.every((word) => entryText.includes(word));
	});
	const shownEntries = matchingEntries.slice(0, 60);
	if (!isOpen) return null;
	const close = () => getDefaultStore().set(paletteOpenAtom, false);
	const run = (entry: PaletteEntry | undefined) => {
		if (!entry) return;
		close();
		entry.run();
	};
	const onKeyDown = (event: React.KeyboardEvent) => {
		event.stopPropagation();
		if (event.key === "Escape") close();
		if (event.key === "ArrowDown") {
			event.preventDefault();
			setActiveIndex((index) => Math.min(shownEntries.length - 1, index + 1));
		}
		if (event.key === "ArrowUp") {
			event.preventDefault();
			setActiveIndex((index) => Math.max(0, index - 1));
		}
		if (event.key === "Enter") run(shownEntries[activeIndex]);
	};
	const scrollIntoView = (element: HTMLElement | null) => element?.scrollIntoView({ block: "nearest" });
	const hasNoMatch = shownEntries.length === 0;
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
							setActiveIndex(0);
						}}
						onKeyDown={onKeyDown}
					/>
				</div>
				<div className="palette-list">
					{hasNoMatch && <div className="palette-empty">Nothing matches “{query}”.</div>}
					{shownEntries.map((entry, index) => (
						<button
							key={entry.id}
							type="button"
							className={`palette-item${index === activeIndex ? " active" : ""}`}
							onPointerEnter={() => setActiveIndex(index)}
							onClick={() => run(entry)}
							ref={index === activeIndex ? scrollIntoView : undefined}
						>
							<span>{entry.label}</span>
							<span className="palette-hint">{entry.hint}</span>
							{entry.keys && <span className="menu-key">{entry.keys}</span>}
						</button>
					))}
				</div>
			</div>
		</div>
	);
}

/** The commands that can run now, then the pages and their frames, then the components to insert. */
function paletteEntries(project: Project): PaletteEntry[] {
	const enabledCommands = COMMANDS.filter(isEnabled);
	const entries: PaletteEntry[] = enabledCommands.map((command) => {
		const keys = keyLabel(command.keys?.[0]);
		return { id: command.id, label: command.label, hint: command.group, keys, run: command.run };
	});
	for (const page of project.pages) {
		const openPage = () => showPage(page.name);
		const pageEntry = { id: `page:${page.name}`, label: page.name, hint: "Open page", run: openPage };
		entries.push(pageEntry);
		for (const frame of page.frames) {
			const key = frameKey(page.name, frame.id);
			const openFrame = () => select(frame.path, page.name);
			const frameEntry = { id: `frame:${key}`, label: frame.name, hint: `Frame in ${page.name}`, run: openFrame };
			entries.push(frameEntry);
		}
	}
	if (insertTarget()) {
		for (const componentName of project.components.keys()) {
			const insert = () => insertComponent(componentName);
			const componentEntry = { id: `insert:${componentName}`, label: componentName, hint: "Insert component", run: insert };
			entries.push(componentEntry);
		}
	}
	return entries;
}

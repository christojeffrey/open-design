import { getDefaultStore, useAtomValue } from "jotai";
import { mainMenu, zoomMenu } from "./menu-items";
import { useProblems } from "./problems";
import { preferencesAtom, setPreferences } from "./prefs.atoms";
import { pageNameAtom, projectAtom, folderPathAtom, saveStateAtom, selectedPathsAtom, currentViewAtom } from "./project.atoms";
import { type MenuItem, menuAtom, problemsOpenAtom } from "./ui.atoms";
import { Icon, IconButton, plural } from "./ui";
import { fitSelection, fitView, startPlay, zoomBy } from "./view-actions";

const store = getDefaultStore();

export function TopBar() {
	const folderPath = useAtomValue(folderPathAtom);
	const pageName = useAtomValue(pageNameAtom);
	const saveState = useAtomValue(saveStateAtom);
	const zoom = useAtomValue(currentViewAtom)?.zoom ?? 1;
	const project = useAtomValue(projectAtom);
	const problems = useProblems(project);
	const showProblems = useAtomValue(problemsOpenAtom);
	const { showLeft, showRight } = useAtomValue(preferencesAtom);

	const errorCount = problems?.filter((problem) => problem.level === "error").length ?? 0;
	const warningCount = (problems?.length ?? 0) - errorCount;
	const openMenu = (event: React.MouseEvent, items: MenuItem[]) => {
		const rect = event.currentTarget.getBoundingClientRect();
		store.set(menuAtom, { x: rect.left, y: rect.bottom + 4, items });
	};
	const openMainMenu = (event: React.MouseEvent) => {
		const items = mainMenu();
		openMenu(event, items);
	};
	const openZoomMenu = (event: React.MouseEvent) => {
		const items = zoomMenu();
		openMenu(event, items);
	};
	const folderLabel = folderName(folderPath);
	const problemsClassName = `bar-btn${errorCount ? " bad" : warningCount ? " warn" : ""}${showProblems ? " active" : ""}`;
	const problemsIcon = errorCount ? "CircleX" : warningCount ? "TriangleAlert" : "CircleCheck";
	const problemsLabel = !problems ? "Checking" : errorCount ? plural(errorCount, "error") : warningCount ? plural(warningCount, "warning") : "No problems";
	const saveMessage = saveState.status === "error" ? saveState.message : "";
	const saveLabel = saveState.status === "saving" ? "Saving…" : saveState.status === "error" ? "Not saved" : "Saved";
	const zoomPercent = Math.round(zoom * 100);
	const showLeftPanel = () => setPreferences({ showLeft: true });
	const showRightPanel = () => setPreferences({ showRight: true });

	return (
		<header className="topbar">
			<IconButton icon="Menu" title="Main menu" onClick={openMainMenu} />
			{!showLeft && <IconButton icon="PanelLeftOpen" title="Show the left panel (⌥⌘1)" onClick={showLeftPanel} />}
			<div className="title">
				<span className="muted">{folderLabel}</span>
				<span className="muted">/</span>
				<span className="page-title">{pageName}</span>
			</div>
			<span className="spacer" />
			<button type="button" className={problemsClassName} onClick={() => store.set(problemsOpenAtom, !showProblems)} title="Problems (⇧⌘M)">
				<Icon name={problemsIcon} />
				{problemsLabel}
			</button>
			<span className={`save ${saveState.status}`} title={saveMessage}>
				{saveLabel}
			</span>
			<button type="button" className="bar-btn" onClick={startPlay} title="Play prototype (P)">
				<Icon name="Play" />
				Play
			</button>
			<button type="button" className="bar-btn zoom" title="Zoom" onClick={openZoomMenu}>
				{zoomPercent}%
				<Icon name="ChevronDown" size={12} />
			</button>
			{!showRight && <IconButton icon="PanelRightOpen" title="Show the right panel (⌥⌘2)" onClick={showRightPanel} />}
		</header>
	);
}

/** Zoom buttons at the bottom right of the canvas. */
export function ZoomControls() {
	const hasSelection = useAtomValue(selectedPathsAtom).length > 0;
	return (
		<div className="zoom-controls">
			<IconButton icon="Minus" title="Zoom out (⌘-)" onClick={() => zoomBy(0.5)} />
			<IconButton icon="Plus" title="Zoom in (⌘=)" onClick={() => zoomBy(2)} />
			<IconButton icon="Maximize" title="Zoom to fit (⇧1)" onClick={() => fitView()} />
			<IconButton icon="Focus" title="Zoom to selection (⇧2)" disabled={!hasSelection} onClick={fitSelection} />
		</div>
	);
}

function folderName(folderPath: string): string {
	return folderPath.split("/").filter(Boolean).slice(-2).join(" / ");
}

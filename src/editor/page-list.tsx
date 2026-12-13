import { getDefaultStore, useAtomValue } from "jotai";
import { COMPONENTS_PAGE, isLibraryPage, pageFileName } from "../core/project";
import { SYSTEM_PAGE } from "../core/tokens";
import type { PageRowProps } from "./page-list.types";
import { deletePage, duplicatePage, newPage, renamePage } from "./pages";
import { preferencesAtom, setPreferences } from "./prefs.atoms";
import { pageNameAtom, pagesAtom, showPage } from "./project.atoms";
import { openOrCreateSystemPage } from "./system";
import { type MenuItem, menuAtom, toastFailure } from "./ui.atoms";
import { Icon, IconButton } from "./ui";

/** The Library group (the system page and the components page) first, then the feature pages. */
export function PageList() {
	const pages = useAtomValue(pagesAtom);
	const pageName = useAtomValue(pageNameAtom);
	const isOpen = useAtomValue(preferencesAtom).pagesOpen;
	const systemPage = pages.find((page) => page.name === SYSTEM_PAGE);
	const componentsPage = pages.find((page) => page.name === COMPONENTS_PAGE);
	const featurePages = pages.filter((page) => !isLibraryPage(page.name)).sort((first, second) => first.name.localeCompare(second.name));
	const foldIcon = isOpen ? "ChevronDown" : "ChevronRight";
	const addSystemPage = () => openOrCreateSystemPage().catch(toastFailure);
	return (
		<section className="pages-section">
			<div className="psec-head">
				<button type="button" className="psec-title" onClick={() => setPreferences({ pagesOpen: !isOpen })} aria-expanded={isOpen}>
					<Icon name={foldIcon} size={12} />
					Pages
				</button>
				<div className="psec-actions">
					<IconButton icon="Plus" title="New page" onClick={newPage} />
				</div>
			</div>
			{isOpen && (
				<div className="page-list">
					<div className="page-group">Library</div>
					{systemPage ? (
						<PageRow page={systemPage} label="System" icon="Palette" frameCount={null} isActive={pageName === systemPage.name} />
					) : (
						<button type="button" className="page-row ghost" onClick={addSystemPage}>
							<Icon name="Palette" size={12} />
							<span>Add the system page</span>
						</button>
					)}
					{componentsPage && <PageRow page={componentsPage} label="Components" icon="Component" frameCount={null} isActive={pageName === componentsPage.name} />}
					<div className="page-group">Features</div>
					{featurePages.map((page) => (
						<PageRow key={page.name} page={page} label={page.name} icon="File" frameCount={page.frames.length} isActive={pageName === page.name} />
					))}
				</div>
			)}
		</section>
	);
}

function PageRow({ page, label, icon, frameCount, isActive }: PageRowProps) {
	const { name, error } = page;
	const isLibrary = isLibraryPage(name);
	const items: MenuItem[] = [
		{ label: "Open", run: () => showPage(name) },
		{ label: "Rename", run: () => renamePage(name) },
		{ label: "Duplicate", run: () => duplicatePage(name) },
		"separator",
		{ label: "Delete", run: () => deletePage(name), danger: true },
	];
	const openContextMenu = (event: React.MouseEvent) => {
		event.preventDefault();
		getDefaultStore().set(menuAtom, { x: event.clientX, y: event.clientY, items });
	};
	const rename = isLibrary ? undefined : () => renamePage(name);
	const onContextMenu = isLibrary ? undefined : openContextMenu;
	const className = `page-row${isActive ? " active" : ""}`;
	const iconClassName = name === COMPONENTS_PAGE ? "comp" : "";
	const fileName = pageFileName(name);
	return (
		<button type="button" className={className} onClick={() => showPage(name)} onDoubleClick={rename} onContextMenu={onContextMenu} title={fileName}>
			<Icon name={icon} size={12} className={iconClassName} />
			<span className="ellipsis">{label}</span>
			{error && <span className="dot bad" title={`Line ${error.line}: ${error.message}`} />}
			<span className="page-count">{frameCount || ""}</span>
		</button>
	);
}

import { type MouseEvent, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { CLOSE_SHOWN_FOLDER_EVENT, type FolderTab, SHOW_FOLDER_EVENT, type TabsMessage } from "../core/protocol";
import { IconButton } from "../editor/ui";
import { focusEditor, saveOpenEditsInEditor } from "./editor-iframes";
import { FolderEditor } from "./folder-editor";
import { OpenFolderForm } from "./open-folder-form";

const RECONNECT_MILLIS = 1000;
const [, addressFolderName] = location.pathname.split("/");
const addressHash = location.hash;

function FolderTabs() {
	const tabsMessage = useTabsMessage();
	const [selectedFolderName, setSelectedFolderName] = useState(addressFolderName);
	const [loadedNames, setLoadedNames] = useState<string[]>([]);
	const [isOpenFolderFormShown, setIsOpenFolderFormShown] = useState(false);
	const folders = tabsMessage?.folders ?? [];
	const shownName = selectedFolderName || folders[0]?.name;
	const shownFolder = folders.find((folder) => folder.name === shownName);

	useEffect(() => {
		if (shownFolder && !loadedNames.includes(shownFolder.name)) setLoadedNames([...loadedNames, shownFolder.name]);
	}, [shownFolder, loadedNames]);

	const showFolder = (folderName: string) => {
		setSelectedFolderName(folderName);
		focusEditor(folderName);
	};
	const showOpenedFolder = (folderName: string) => {
		setIsOpenFolderFormShown(false);
		showFolder(folderName);
	};
	const openAnotherFolder = () => {
		if (tabsMessage?.canPickFolder) fetch("/pick-folder", { method: "POST" });
		else setIsOpenFolderFormShown(true);
	};
	const cancelOpenFolder = () => {
		setIsOpenFolderFormShown(false);
		if (shownFolder) focusEditor(shownFolder.name);
	};
	const closeFolder = async (folder: FolderTab) => {
		const index = folders.indexOf(folder);
		const neighbor = folders[index + 1] ?? folders[index - 1];
		const isSaved = await saveOpenEditsInEditor(folder.name);
		if (!isSaved && !window.confirm(`Some changes in ${folder.name} are not saved. Close it anyway?`)) return;
		await fetch(`/${folder.name}/api/close`, { method: "POST" });
		// The user can choose another tab while the last edits are saved.
		if (folder === shownFolder) setSelectedFolderName((name) => (name === selectedFolderName ? (neighbor?.name ?? "") : name));
		if (neighbor) return;
		history.replaceState(null, "", "/");
		document.title = "open-design";
	};

	useEffect(() => {
		const onShowFolder = (event: Event) => event instanceof CustomEvent && showOpenedFolder(event.detail);
		const onCloseShownFolder = () => shownFolder && closeFolder(shownFolder);
		window.addEventListener(SHOW_FOLDER_EVENT, onShowFolder);
		window.addEventListener(CLOSE_SHOWN_FOLDER_EVENT, onCloseShownFolder);
		return () => {
			window.removeEventListener(SHOW_FOLDER_EVENT, onShowFolder);
			window.removeEventListener(CLOSE_SHOWN_FOLDER_EVENT, onCloseShownFolder);
		};
	});

	if (!tabsMessage) return null;
	const missingTitle = shownName ? `${shownName} is not open` : "No folder is open";

	return (
		<div className="folder-tabs-page">
			<nav className="folder-tabs" aria-label="Open folders" onMouseDown={keepEditorFocus}>
				{folders.map((folder) => (
					<Tab key={folder.name} folder={folder} isShown={folder === shownFolder} onShow={() => showFolder(folder.name)} onClose={() => closeFolder(folder)} />
				))}
				{shownFolder && <IconButton icon="Plus" title="Open a folder" onClick={openAnotherFolder} />}
			</nav>
			<main className="folder-editors">
				{folders
					.filter((folder) => loadedNames.includes(folder.name))
					.map((folder) => (
						<FolderEditor key={folder.name} folderName={folder.name} isShown={folder === shownFolder} initialHash={folder.name === addressFolderName ? addressHash : ""} />
					))}
				{!shownFolder && (
					<div className="no-folder">
						<OpenFolderForm title={missingTitle} onOpened={showOpenedFolder} />
					</div>
				)}
			</main>
			{isOpenFolderFormShown && (
				<div className="modal-backdrop" onPointerDown={(event) => event.target === event.currentTarget && cancelOpenFolder()}>
					<OpenFolderForm title="Open a folder" onOpened={showOpenedFolder} onCancel={cancelOpenFolder} />
				</div>
			)}
		</div>
	);
}

/** A click in the tab bar must not take the keyboard shortcuts from the editor. */
function keepEditorFocus(event: MouseEvent): void {
	event.preventDefault();
}

type TabProps = { folder: FolderTab; isShown: boolean; onShow: () => void; onClose: () => void };

function Tab({ folder, isShown, onShow, onClose }: TabProps) {
	const className = `folder-tab${isShown ? " active" : ""}`;
	const onClick = (event: MouseEvent) => {
		// The browser opens these clicks in a new browser tab or window.
		if (event.metaKey || event.ctrlKey || event.shiftKey) return;
		event.preventDefault();
		onShow();
	};
	return (
		<div className={className}>
			<a className="ellipsis" href={`/${folder.name}/`} title={folder.path} aria-current={isShown ? "page" : undefined} onClick={onClick}>
				{folder.name}
			</a>
			<IconButton icon="X" title={`Close ${folder.name}`} onClick={onClose} />
		</div>
	);
}

/** Null until the server sends the first list. */
function useTabsMessage(): TabsMessage | null {
	const [tabsMessage, setTabsMessage] = useState<TabsMessage | null>(null);
	useEffect(() => {
		const connect = () => {
			const socket = new WebSocket(`${location.origin.replace("http", "ws")}/ws`);
			socket.onmessage = (event) => setTabsMessage(JSON.parse(event.data));
			socket.onclose = () => setTimeout(connect, RECONNECT_MILLIS);
		};
		connect();
	}, []);
	return tabsMessage;
}

const rootElement = document.getElementById("root");
if (rootElement) createRoot(rootElement).render(<FolderTabs />);

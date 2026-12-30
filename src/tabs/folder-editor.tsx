import { useEffect, useRef, useState } from "react";
import { EDITOR_HASH_MESSAGE } from "../core/protocol";
import { editorIframes, focusEditor } from "./editor-iframes";

type FolderEditorProps = { folderName: string; isShown: boolean; initialHash: string };

/** The editor of one folder. It stays loaded behind the other tabs, so it keeps its page, zoom, selection and undo steps. */
export function FolderEditor({ folderName, isShown, initialHash }: FolderEditorProps) {
	const iframeRef = useRef<HTMLIFrameElement>(null);
	// A changed `src` would load the editor again.
	const [src] = useState(`/${folderName}/editor${initialHash}`);

	useEffect(() => {
		if (iframeRef.current) editorIframes.set(folderName, iframeRef.current);
		return () => void editorIframes.delete(folderName);
	}, [folderName]);

	useEffect(() => {
		const editorWindow = iframeRef.current?.contentWindow;
		if (!isShown || !editorWindow) return;
		const showInAddressBar = () => {
			const { hash } = editorWindow.location;
			history.replaceState(null, "", `/${folderName}/${hash}`);
			const pageName = new URLSearchParams(hash.slice(1)).get("page");
			document.title = pageName ? `${pageName} · ${folderName}` : folderName;
		};
		const onMessage = (event: MessageEvent) => {
			if (event.source === editorWindow && event.data === EDITOR_HASH_MESSAGE) showInAddressBar();
		};
		const onHashChange = () => {
			editorWindow.location.hash = location.hash;
		};
		focusEditor(folderName);
		if (editorWindow.location.pathname === `/${folderName}/editor`) showInAddressBar();
		window.addEventListener("message", onMessage);
		window.addEventListener("hashchange", onHashChange);
		return () => {
			window.removeEventListener("message", onMessage);
			window.removeEventListener("hashchange", onHashChange);
		};
	}, [isShown, folderName]);

	const className = `folder-editor${isShown ? "" : " away"}`;
	return <iframe ref={iframeRef} title={folderName} src={src} className={className} onLoad={() => isShown && focusEditor(folderName)} />;
}

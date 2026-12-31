import { useState } from "react";
import type { OpenFolderRequest, OpenFolderResponse } from "../core/protocol";

type OpenFolderFormProps = { title: string; onOpened: (folderName: string) => void; onCancel?: () => void };

export function OpenFolderForm({ title, onOpened, onCancel }: OpenFolderFormProps) {
	const [path, setPath] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [isOpening, setIsOpening] = useState(false);
	const openFolder = async () => {
		setIsOpening(true);
		try {
			const opened = await requestOpenFolder({ path: path.trim() });
			if ("name" in opened) return onOpened(opened.name);
			setError(opened.error);
		} catch {
			setError("The server does not answer. Start it again, then retry.");
		}
		setIsOpening(false);
	};
	return (
		<form
			className="modal"
			onSubmit={(event) => {
				event.preventDefault();
				openFolder();
			}}
			onKeyDown={(event) => event.key === "Escape" && onCancel?.()}
		>
			<div className="modal-title">{title}</div>
			<label className="modal-field">
				<span>Folder path</span>
				<input
					className="input"
					autoFocus
					spellCheck={false}
					value={path}
					placeholder="~/projects/my-app/design…"
					onChange={(event) => {
						setPath(event.target.value);
						setError(null);
					}}
				/>
				{error && <span className="modal-error">{error}</span>}
			</label>
			<div className="modal-actions">
				{onCancel && (
					<button type="button" className="btn" onClick={onCancel}>
						Cancel
					</button>
				)}
				<button type="submit" className="btn primary" disabled={isOpening || path.trim() === ""}>
					{isOpening ? "Opening…" : "Open folder"}
				</button>
			</div>
		</form>
	);
}

async function requestOpenFolder(openFolderRequest: OpenFolderRequest): Promise<OpenFolderResponse> {
	const body = JSON.stringify(openFolderRequest);
	const response = await fetch("/folders", { method: "POST", body });
	return response.json();
}

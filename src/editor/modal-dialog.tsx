import { getDefaultStore, useAtomValue } from "jotai";
import { useState } from "react";
import type { ModalDialogProps } from "./modal-dialog.types";
import { type Modal, modalAtom } from "./ui.atoms";

let modalCount = 0;
const modalKeys = new WeakMap<Modal, number>();

export function ModalHost() {
	const modal = useAtomValue(modalAtom);
	if (!modal) return null;
	if (!modalKeys.has(modal)) modalKeys.set(modal, ++modalCount);
	const modalKey = modalKeys.get(modal);
	return <ModalDialog key={modalKey} modal={modal} />;
}

function ModalDialog({ modal }: ModalDialogProps) {
	const [value, setValue] = useState(modal.kind === "prompt" ? modal.value : "");
	const [error, setError] = useState<string | null>(null);
	const close = () => getDefaultStore().set(modalAtom, null);
	const submit = () => {
		if (modal.kind === "confirm") {
			close();
			modal.onSubmit();
			return;
		}
		const trimmedValue = value.trim();
		const message = modal.onSubmit(trimmedValue);
		if (message) setError(message);
		else close();
	};
	const isPrompt = modal.kind === "prompt";
	const isDanger = modal.kind === "confirm" && modal.danger;
	const placeholder = modal.kind === "prompt" && modal.placeholder ? `${modal.placeholder}…` : undefined;
	const submitClassName = `btn ${isDanger ? "danger" : "primary"}`;
	return (
		<div className="modal-backdrop" onPointerDown={(event) => event.target === event.currentTarget && close()}>
			<form
				className="modal"
				onSubmit={(event) => {
					event.preventDefault();
					submit();
				}}
				onKeyDown={(event) => {
					if (event.key === "Escape") close();
					event.stopPropagation();
				}}
			>
				<div className="modal-title">{modal.title}</div>
				{isPrompt ? (
					<label className="modal-field">
						<span>{modal.label}</span>
						<input
							className="input"
							autoFocus
							value={value}
							placeholder={placeholder}
							onFocus={(event) => event.currentTarget.select()}
							onChange={(event) => {
								setValue(event.target.value);
								setError(null);
							}}
						/>
						{error && <span className="modal-error">{error}</span>}
					</label>
				) : (
					<p className="modal-message">{modal.message}</p>
				)}
				<div className="modal-actions">
					<button type="button" className="btn" onClick={close}>
						Cancel
					</button>
					<button type="submit" className={submitClassName} autoFocus={!isPrompt}>
						{modal.submit}
					</button>
				</div>
			</form>
		</div>
	);
}

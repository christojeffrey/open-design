import { useAtomValue } from "jotai";
import { toastAtom } from "./ui.atoms";
import { Icon } from "./ui";

export function Toast() {
	const toast = useAtomValue(toastAtom);
	if (!toast) return null;
	const isError = toast.tone === "error";
	return (
		<div className={`toast ${toast.tone}`} role="status">
			{isError && <Icon name="CircleAlert" />}
			{toast.text}
		</div>
	);
}

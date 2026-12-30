import type { OpenFolderRequest, OpenFolderResponse } from "../core/protocol";
import { stringField } from "./utils";

/** Opens the folder in the open-design server that already runs on `port`. Null when none runs there. */
export async function openFolderInRunningServer(port: number, openFolderRequest: OpenFolderRequest): Promise<OpenFolderResponse | null> {
	const body = JSON.stringify(openFolderRequest);
	let answer: unknown;
	try {
		const response = await fetch(`http://127.0.0.1:${port}/folders`, { method: "POST", body });
		answer = await response.json();
	} catch {
		return null;
	}
	const name = stringField(answer, "name");
	if (name) return { name };
	const error = stringField(answer, "error");
	return error ? { error } : null;
}

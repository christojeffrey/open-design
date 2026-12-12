import { useState } from "react";
import { nodeSource, replaceNode } from "../../core/edit";
import type { Path } from "../../core/parse";
import { PAGE_SUFFIX } from "../../core/project";
import { currentPage, edit, toast, useStore } from "../store";
import { IconButton } from "../ui";
import { Row } from "./fields";

export function CodeTab({ path }: { path: Path | null }) {
	const page = useStore(currentPage);
	const source = page && path ? nodeSource(page.text, path) : (page?.text ?? "");
	const [draft, setDraft] = useState<string | null>(null);
	const text = draft ?? source;
	return (
		<div className="code-tab">
			<textarea className="code-area mono" spellCheck={false} value={text} onChange={(event) => setDraft(event.target.value)} aria-label="Markup of the selection" />
			<Row>
				<button
					type="button"
					className="btn primary"
					disabled={draft === null || draft === source}
					onClick={() => {
						if (draft === null) return;
						const ok = path ? edit((pageText) => ({ source: replaceNode(pageText, path, draft), path })) : edit(() => draft);
						if (ok) setDraft(null);
					}}
				>
					Apply
				</button>
				<button type="button" className="btn" disabled={draft === null} onClick={() => setDraft(null)}>
					Reset
				</button>
				<span className="spacer" />
				<IconButton icon="Copy" title="Copy" onClick={() => navigator.clipboard.writeText(text).then(() => toast("Copied the markup"))} />
			</Row>
			<p className="hint">{path ? "The markup of the selected layer." : `The whole ${page?.name}${PAGE_SUFFIX}.`} Apply writes it to the file.</p>
		</div>
	);
}
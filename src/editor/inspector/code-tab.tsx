import { useAtomValue } from "jotai";
import { useState } from "react";
import { nodeSource, replaceNode } from "../../core/edit";
import type { Path } from "../../core/parse";
import { PAGE_SUFFIX } from "../../core/project";
import { edit } from "../page-edits";
import { currentPageAtom } from "../project.atoms";
import { toast, toastFailure } from "../ui.atoms";
import { IconButton } from "../ui";
import { Row } from "./fields";

export function CodeTab({ path }: { path: Path | null }) {
	const page = useAtomValue(currentPageAtom);
	const source = page && path ? nodeSource(page.text, path) : (page?.text ?? "");
	const draftKey = `${page?.name}:${path}\n${source}`;
	const [edited, setEdited] = useState<{ draftKey: string; text: string } | null>(null);
	// Apply writes over the selected layer, so a draft of other markup must not survive a new selection or an outside change.
	const draft = edited?.draftKey === draftKey ? edited.text : null;
	const text = draft ?? source;
	return (
		<div className="code-tab">
			<textarea className="code-area mono" spellCheck={false} value={text} onChange={(event) => setEdited({ draftKey, text: event.target.value })} aria-label="Markup of the selection" />
			<Row>
				<button
					type="button"
					className="btn primary"
					disabled={draft === null || draft === source}
					onClick={() => {
						if (draft === null) return;
						const ok = path ? edit((pageText) => ({ source: replaceNode(pageText, path, draft), path })) : edit(() => draft);
						if (ok) setEdited(null);
					}}
				>
					Apply
				</button>
				<button type="button" className="btn" disabled={draft === null} onClick={() => setEdited(null)}>
					Reset
				</button>
				<span className="spacer" />
				<IconButton icon="Copy" title="Copy" onClick={() => navigator.clipboard.writeText(text).then(() => toast("Copied the markup"), toastFailure)} />
			</Row>
			<p className="hint">{path ? "The markup of the selected layer." : `The whole ${page?.name}${PAGE_SUFFIX}.`} Apply writes it to the file.</p>
		</div>
	);
}
import { useAtomValue } from "jotai";
import { useState } from "react";
import { unindentedNodeMarkup, replaceNode } from "../../core/edit";
import { PAGE_SUFFIX } from "../../core/project";
import { edit } from "../page-edits";
import { currentPageAtom } from "../project.atoms";
import { toast, toastFailure } from "../ui.atoms";
import { IconButton, Row } from "../ui";
import type { CodeTabProps } from "./code-tab.types";

export function CodeTab({ path }: CodeTabProps) {
	const page = useAtomValue(currentPageAtom);
	const markup = page && path ? unindentedNodeMarkup(page.text, path) : (page?.text ?? "");
	const draftKey = `${page?.name}:${path}\n${markup}`;
	const [edited, setEdited] = useState<{ draftKey: string; text: string } | null>(null);
	// Apply writes over the selected layer, so a draft of other markup must not survive a new selection or an outside change.
	const draft = edited?.draftKey === draftKey ? edited.text : null;
	const shownMarkup = draft ?? markup;
	const canApply = draft !== null && draft !== markup;
	const hasDraft = draft !== null;
	const scopeHint = path ? "The markup of the selected layer." : `The whole ${page?.name}${PAGE_SUFFIX}.`;
	const apply = () => {
		if (draft === null) return;
		const isApplied = path ? edit((text) => ({ text: replaceNode(text, path, draft), path })) : edit(() => draft);
		if (isApplied) setEdited(null);
	};
	const copy = () => navigator.clipboard.writeText(shownMarkup).then(() => toast("Copied the markup"), toastFailure);
	return (
		<div className="code-tab">
			<textarea className="code-area mono" spellCheck={false} value={shownMarkup} onChange={(event) => setEdited({ draftKey, text: event.target.value })} aria-label="Markup of the selection" />
			<Row>
				<button type="button" className="btn primary" disabled={!canApply} onClick={apply}>
					Apply
				</button>
				<button type="button" className="btn" disabled={!hasDraft} onClick={() => setEdited(null)}>
					Reset
				</button>
				<span className="spacer" />
				<IconButton icon="Copy" title="Copy" onClick={copy} />
			</Row>
			<p className="hint">{scopeHint} Apply writes it to the file.</p>
		</div>
	);
}

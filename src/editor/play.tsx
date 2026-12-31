import { getDefaultStore, useAtomValue } from "jotai";
import { useEffect, useState } from "react";
import { frameKey } from "../core/frames";
import { findFrame, renderFrameHtml } from "../core/project";
import { FrameDocument } from "./frame-view";
import { closeThread } from "./comments";
import { PlayComments } from "./play-comments";
import { PlayNotes } from "./play-notes";
import { cssVersionAtom, projectAtom } from "./project.atoms";
import { playFrameKeysAtom, toggleCommentTool, toolAtom } from "./ui.atoms";
import { Checkbox, Icon } from "./ui";
import { goBackInPlay, screenBesidePlayed, stepInPlay } from "./view-actions";

const AUTO_PLAY_STEP_MS = 6500;

export function PlayOverlay() {
	const frameKeys = useAtomValue(playFrameKeysAtom);
	const project = useAtomValue(projectAtom);
	const cssVersion = useAtomValue(cssVersionAtom);
	const isCommenting = useAtomValue(toolAtom) === "comment";
	const [windowSize, setWindowSize] = useState({ w: window.innerWidth, h: window.innerHeight });
	const [showsLinks, setShowsLinks] = useState(false);
	const [showsNotes, setShowsNotes] = useState(false);
	const [playsAlone, setPlaysAlone] = useState(false);
	const [readyFrame, setReadyFrame] = useState<{ key: string; html: string; frameDocument: Document } | null>(null);
	useEffect(() => {
		const onResize = () => setWindowSize({ w: window.innerWidth, h: window.innerHeight });
		window.addEventListener("resize", onResize);
		return () => window.removeEventListener("resize", onResize);
	}, []);
	useEffect(() => {
		if (!playsAlone) return;
		if (!frameKeys || !screenBesidePlayed(1)) return setPlaysAlone(false);
		const timer = setTimeout(() => stepInPlay(1), AUTO_PLAY_STEP_MS);
		return () => clearTimeout(timer);
	}, [playsAlone, frameKeys]);
	useEffect(() => {
		if (isCommenting) setPlaysAlone(false);
	}, [isCommenting]);
	if (!frameKeys) return null;
	const key = frameKeys[frameKeys.length - 1];
	const frame = findFrame(project, key);
	const setFrameKeys = (keys: string[] | null) => getDefaultStore().set(playFrameKeysAtom, keys);
	const close = () => setFrameKeys(null);
	const frameOptions = project.pages
		.flatMap((page) => page.frames)
		.map((optionFrame) => {
			const optionKey = frameKey(optionFrame.pageName, optionFrame.id);
			return { key: optionKey, label: `${optionFrame.pageName} › ${optionFrame.name}` };
		});
	const widthScale = frame ? (windowSize.w - 80) / frame.w : 1;
	const heightScale = frame ? (windowSize.h - 120) / frame.h : 1;
	const scale = Math.min(1, widthScale, heightScale);
	const scalePercent = Math.round(scale * 100);
	const sizeLabel = frame ? `${frame.w} × ${frame.h} · ${scalePercent}%` : "";
	const html = frame ? renderFrameHtml(project, frame) : "";
	const onReady = (frameDocument: Document) => {
		setReadyFrame({ key, html, frameDocument });
		forwardKeysToEditor(frameDocument);
		if (!showsLinks) return;
		for (const element of linkedElements(frameDocument)) element.style.outline = "2px solid rgb(13 153 255 / 0.6)";
	};
	const onClick = (event: MouseEvent, frameDocument: Document) => {
		setPlaysAlone(false);
		closeThread();
		const view = frameDocument.defaultView;
		const linkElement = view && event.target instanceof view.Element ? event.target.closest("[data-goto]") : null;
		const isOwnControl = view && event.target instanceof view.Element && event.target.closest("details, a");
		if (!linkElement) return isOwnControl ? undefined : flashLinks(frameDocument, showsLinks);
		const gotoKey = linkElement.getAttribute("data-goto");
		if (gotoKey && findFrame(project, gotoKey)) setFrameKeys([...frameKeys, gotoKey]);
	};
	return (
		<div className="play">
			<div className="play-bar">
				<button type="button" onClick={goBackInPlay} disabled={frameKeys.length < 2}>
					<Icon name="ArrowLeft" /> Back
				</button>
				<select value={key} onChange={(event) => setFrameKeys([...frameKeys, event.target.value])} aria-label="Frame">
					{frameOptions.map((frameOption) => (
						<option key={frameOption.key} value={frameOption.key}>
							{frameOption.label}
						</option>
					))}
				</select>
				<Checkbox isDark checked={showsLinks} onChange={setShowsLinks}>
					Show links
				</Checkbox>
				<Checkbox isDark checked={showsNotes} onChange={setShowsNotes}>
					Show notes
				</Checkbox>
				<Checkbox isDark checked={playsAlone} onChange={setPlaysAlone}>
					Auto-play
				</Checkbox>
				<button type="button" className={isCommenting ? "active" : undefined} aria-pressed={isCommenting} title="Comment (C)" onClick={toggleCommentTool}>
					<Icon name="MessageCircle" /> Comment
				</button>
				<span className="spacer" />
				<span className="muted">{sizeLabel}</span>
				<button type="button" onClick={close}>
					<Icon name="X" /> Close
				</button>
			</div>
			{frame ? (
				<div className="play-body">
					<div className="play-stage" style={{ width: frame.w * scale, height: frame.h * scale }}>
						<div style={{ transform: `scale(${scale})`, transformOrigin: "0 0", width: frame.w, height: frame.h }}>
							<FrameDocument key={`${showsLinks}`} html={html} cssVersion={cssVersion} width={frame.w} height={frame.h} onReady={onReady} onClick={onClick} />
						</div>
					</div>
					{showsNotes && readyFrame?.key === key && (
						<PlayNotes key={`${key}${readyFrame.html}`} project={project} frameDocument={readyFrame.frameDocument} scale={scale} stageHeight={frame.h * scale} />
					)}
					{readyFrame?.key === key && <PlayComments key={key} frame={frame} frameDocument={readyFrame.frameDocument} html={readyFrame.html} scale={scale} />}
				</div>
			) : (
				<div className="muted pad">No frame {key}</div>
			)}
			<div className="play-help muted">Click a linked layer to follow it. Space or → goes to the next screen of the section, ← to the one before. C and a click adds a comment. With Show notes, point at a dot to read its note. Backspace goes back, Esc closes.</div>
		</div>
	);
}

/** After a click in the frame, its document has the focus, so the editor gets no keys. Space still opens a focused question. */
function forwardKeysToEditor(frameDocument: Document): void {
	frameDocument.onkeydown = (event) => {
		const opensQuestion = event.key === " " && frameDocument.activeElement?.tagName === "SUMMARY";
		if (opensQuestion) return;
		const editorEvent = new KeyboardEvent("keydown", { key: event.key, metaKey: event.metaKey, ctrlKey: event.ctrlKey, altKey: event.altKey });
		window.dispatchEvent(editorEvent);
	};
}

function linkedElements(frameDocument: Document): NodeListOf<HTMLElement> {
	return frameDocument.querySelectorAll<HTMLElement>("[data-goto]");
}

/** A click beside a link shows where the links are, for half a second. */
function flashLinks(frameDocument: Document, showsLinks: boolean): void {
	for (const element of linkedElements(frameDocument)) {
		element.style.outline = "2px solid rgb(13 153 255 / 0.8)";
		element.style.outlineOffset = "2px";
		setTimeout(() => {
			element.style.outline = showsLinks ? "2px solid rgb(13 153 255 / 0.6)" : "";
			element.style.outlineOffset = "";
		}, 500);
	}
}

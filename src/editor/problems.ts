import { getDefaultStore } from "jotai";
import { useEffect, useState } from "react";
import { findProblems, frameRenderProblems } from "../core/problems";
import { type Project, componentsText } from "../core/project";
import { type Frame, type Problem, frameMarkup } from "../core/render";
import { viewsAtom } from "./project.atoms";

/** The check waits this long after a pan or zoom: one frame can take 100 ms to render, longer than the idle time between two frames of a pan. */
const VIEW_SETTLE_MILLIS = 300;

const problemRuns = new WeakMap<Project, Promise<Problem[]>>();
let latestProject: Project | null = null;
/** The render problems of each frame, for the components in `renderedComponentsText`. A frame with the same key renders the same. */
let renderProblemsByKey = new Map<string, Problem[]>();
let renderedComponentsText = "";
let lastViews = getDefaultStore().get(viewsAtom);
let viewMovedAt = 0;

export function useProblems(project: Project): Problem[] | null {
	const [problems, setProblems] = useState<Problem[] | null>(null);
	useEffect(() => {
		let isCurrent = true;
		setProblems(null);
		problemsInIdleTime(project).then((found) => isCurrent && setProblems(found));
		return () => {
			isCurrent = false;
		};
	}, [project]);
	return problems;
}

function problemsInIdleTime(project: Project): Promise<Problem[]> {
	latestProject = project;
	const startedRun = problemRuns.get(project);
	if (startedRun) return startedRun;
	const problemRun = new Promise<Problem[]>((resolve) => collectProblemsInIdleSlices(project, resolve));
	problemRuns.set(project, problemRun);
	return problemRun;
}

/** A newer project stops this run, and its promise never resolves. */
function collectProblemsInIdleSlices(project: Project, resolve: (problems: Problem[]) => void): void {
	const latestComponentsText = componentsText(project);
	const problemsByKey = new Map<string, Problem[]>();
	const parsedPages = project.pages.filter((page) => page.designTree && !page.error);
	const frames = parsedPages.flatMap((page) => page.frames.map((frame) => ({ frame, key: renderCacheKey(page.text, frame) })));
	let index = 0;
	const step = (deadline: IdleDeadline) => {
		if (project !== latestProject) return;
		if (latestComponentsText !== renderedComponentsText) {
			renderProblemsByKey = new Map();
			renderedComponentsText = latestComponentsText;
		}
		if (viewMovedLately()) {
			setTimeout(() => requestIdleCallback(step), VIEW_SETTLE_MILLIS);
			return;
		}
		while (index < frames.length && deadline.timeRemaining() > 1 && !viewMovedLately()) {
			const { frame, key } = frames[index++];
			const frameProblems = renderProblemsByKey.get(key) ?? frameRenderProblems(project, frame);
			renderProblemsByKey.set(key, frameProblems);
			problemsByKey.set(key, frameProblems);
		}
		if (index < frames.length) {
			requestIdleCallback(step);
			return;
		}
		renderProblemsByKey = problemsByKey;
		const keyEntries = frames.map(({ frame, key }): [Frame, string] => [frame, key]);
		const keysByFrame = new Map(keyEntries);
		const projectProblems = findProblems(project, (frame) => {
			const cacheKey = keysByFrame.get(frame) ?? "";
			return problemsByKey.get(cacheKey) ?? [];
		});
		resolve(projectProblems);
	};
	requestIdleCallback(step);
}

function viewMovedLately(): boolean {
	const views = getDefaultStore().get(viewsAtom);
	if (views !== lastViews) {
		lastViews = views;
		viewMovedAt = performance.now();
	}
	return performance.now() - viewMovedAt < VIEW_SETTLE_MILLIS;
}

function renderCacheKey(pageText: string, frame: Frame): string {
	return `${frame.pageName}\n${frame.path}\n${frame.line}\n${frameMarkup(pageText, frame)}`;
}

/** The problems of the project, found while the browser is idle, so the check never stops the editor. */
import { getDefaultStore } from "jotai";
import { useEffect, useState } from "react";
import { type Project, checkProject, componentsSource, frameRenderProblems } from "../core/project";
import type { FrameInfo, Problem } from "../core/render";
import { viewsAtom } from "./project.atoms";

/** The check waits this long after a pan or zoom: one frame can take 100 ms to render, longer than the idle time between two frames of a pan. */
const STILL_VIEW_MILLIS = 300;

const checks = new WeakMap<Project, Promise<Problem[]>>();
let latestProject: Project | null = null;
/** The render problems of each frame, by frame key, for the components in `renderedComponents`. A frame with the same key renders the same. */
let renderProblemsByKey = new Map<string, Problem[]>();
let renderedComponents = "";

export function useProblems(project: Project): Problem[] | null {
	const [problems, setProblems] = useState<Problem[] | null>(null);
	useEffect(() => {
		let current = true;
		setProblems(null);
		checkInIdleTime(project).then((found) => current && setProblems(found));
		return () => {
			current = false;
		};
	}, [project]);
	return problems;
}

function checkInIdleTime(project: Project): Promise<Problem[]> {
	latestProject = project;
	const started = checks.get(project);
	if (started) return started;
	const check = new Promise<Problem[]>((resolve) => {
		const components = componentsSource(project);
		const found = new Map<string, Problem[]>();
		const frames = project.pages.flatMap((page) => (page.designTree && !page.error ? page.frames.map((frame) => ({ frame, key: frameKey(page.text, frame) })) : []));
		let index = 0;
		const step = (deadline: IdleDeadline) => {
			if (project !== latestProject) return;
			if (components !== renderedComponents) {
				renderProblemsByKey = new Map();
				renderedComponents = components;
			}
			if (viewMovedLately()) {
				setTimeout(() => requestIdleCallback(step), STILL_VIEW_MILLIS);
				return;
			}
			while (index < frames.length && deadline.timeRemaining() > 1 && !viewMovedLately()) {
				const { frame, key } = frames[index++];
				const problems = renderProblemsByKey.get(key) ?? frameRenderProblems(project, frame);
				renderProblemsByKey.set(key, problems);
				found.set(key, problems);
			}
			if (index < frames.length) {
				requestIdleCallback(step);
				return;
			}
			renderProblemsByKey = found;
			const keys = new Map(frames.map(({ frame, key }) => [frame, key]));
			resolve(checkProject(project, (frame) => found.get(keys.get(frame) ?? "") ?? []));
		};
		requestIdleCallback(step);
	});
	checks.set(project, check);
	return check;
}

let lastViews = getDefaultStore().get(viewsAtom);
let viewMovedAt = 0;

function viewMovedLately(): boolean {
	const views = getDefaultStore().get(viewsAtom);
	if (views !== lastViews) {
		lastViews = views;
		viewMovedAt = performance.now();
	}
	return performance.now() - viewMovedAt < STILL_VIEW_MILLIS;
}

function frameKey(pageText: string, frame: FrameInfo): string {
	return `${frame.page}\n${frame.path}\n${frame.line}\n${pageText.slice(frame.node.start, frame.node.end)}`;
}


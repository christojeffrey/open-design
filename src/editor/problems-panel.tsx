import { getDefaultStore, useAtomValue } from "jotai";
import { type Path, walk } from "../core/parse";
import { PAGE_SUFFIX } from "../core/project";
import type { ProblemRowProps } from "./problems-panel.types";
import { useProblems } from "./problems";
import { projectAtom, select, findPage } from "./project.atoms";
import { problemsOpenAtom } from "./ui.atoms";
import { Icon, IconButton } from "./ui";

export function ProblemsPanel() {
	const show = useAtomValue(problemsOpenAtom);
	const project = useAtomValue(projectAtom);
	const problems = useProblems(project);
	if (!show) return null;
	if (!problems) return <div className="problems"><p className="hint pad">Checking…</p></div>;
	const hasNoProblems = problems.length === 0;
	return (
		<div className="problems">
			<div className="problems-head">
				<span>Problems</span>
				<span className="spacer" />
				<IconButton icon="X" title="Close" onClick={() => getDefaultStore().set(problemsOpenAtom, false)} />
			</div>
			{hasNoProblems && <p className="hint pad">No problems. `bun run check` reports the same list.</p>}
			{problems.map((problem, index) => (
				<ProblemRow key={index} problem={problem} />
			))}
		</div>
	);
}

function ProblemRow({ problem }: ProblemRowProps) {
	const icon = problem.level === "error" ? "CircleX" : "TriangleAlert";
	return (
		<button type="button" className={`problem ${problem.level}`} onClick={() => selectLayerAtLine(problem.pageName, problem.line)}>
			<Icon name={icon} size={12} />
			<span className="mono">
				{problem.pageName}
				{PAGE_SUFFIX}:{problem.line}
			</span>
			<span>{problem.message}</span>
		</button>
	);
}

/** Selects the deepest layer that holds a line of a page. */
function selectLayerAtLine(pageName: string, line: number): void {
	const page = findPage(pageName);
	let deepestPath: Path | null = null;
	if (page?.designTree) {
		walk(page.designTree.children, (node, path) => {
			if (node.line <= line && node.endLine >= line) deepestPath = path;
		});
	}
	select(deepestPath, pageName);
}

import { findCopyProblems } from "../core/copies";
import { findProblems, formatProblem, uniqueSortedProblems } from "../core/problems";
import { readDesignConfig } from "../server/config";
import { readProject } from "../server/design-folder";
import { findLayoutProblems } from "../server/layout";

type CheckOptions = { folderPath: string; layout: boolean; browserPath: string | undefined };

export async function runCheck({ folderPath, layout, browserPath }: CheckOptions): Promise<void> {
	const project = readProject(folderPath);
	const config = readDesignConfig(folderPath);
	const fileProblems = findProblems(project);
	const copyProblems = findCopyProblems(project, config.copies);
	const layoutProblems = layout ? await findLayoutProblems(folderPath, browserPath) : [];
	const problems = uniqueSortedProblems([...fileProblems, ...copyProblems, ...layoutProblems]);
	for (const problem of problems) {
		const line = formatProblem(problem);
		console.log(line);
	}
	const errorCount = problems.filter((problem) => problem.level === "error").length;
	console.log(`${errorCount} errors, ${problems.length - errorCount} warnings`);
	process.exit(errorCount ? 1 : 0);
}

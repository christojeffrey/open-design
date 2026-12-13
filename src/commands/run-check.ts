import { findProblems, formatProblem } from "../core/problems";
import { readProject } from "../server/design-folder";

export async function runCheck(folderPath: string): Promise<void> {
	const project = readProject(folderPath);
	const problems = findProblems(project);
	for (const problem of problems) {
		const line = formatProblem(problem);
		console.log(line);
	}
	const errorCount = problems.filter((problem) => problem.level === "error").length;
	console.log(`${errorCount} errors, ${problems.length - errorCount} warnings`);
	process.exit(errorCount ? 1 : 0);
}

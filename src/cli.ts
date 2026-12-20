#!/usr/bin/env bun
/**
 * open-design dev <folder>                 open the editor on a design folder; --host, --port
 * open-design check <folder>               list problems; exit 1 on an error; --layout, --browser
 * open-design render <folder> [filter]     write PNGs of the frames to <folder>/out/; --browser
 * open-design comments <folder>            list the open comments of each page
 * open-design --version                    print the version
 */
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { version } from "../package.json";
import { listOpenComments } from "./commands/list-open-comments";
import { renderPngs } from "./commands/render-pngs";
import { runCheck } from "./commands/run-check";
import { runDev } from "./commands/run-dev";
import { expandHome } from "./server/utils";

const { values: flags, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		host: { type: "string" },
		port: { type: "string", default: "4400" },
		browser: { type: "string" },
		layout: { type: "boolean", default: false },
		version: { type: "boolean", short: "v" },
	},
});
const [command, folder = ".", filter = ""] = positionals;
const expandedFolder = expandHome(folder);
const folderPath = resolve(expandedFolder);

if (flags.version || command === "version") {
	console.log(version);
	process.exit(0);
}
const commands: Record<string, () => Promise<void>> = {
	dev: () => {
		const port = Number(flags.port);
		return runDev({ folderPath, host: flags.host, port });
	},
	check: () => runCheck({ folderPath, layout: flags.layout, browserPath: flags.browser }),
	render: () => renderPngs(folderPath, filter, flags.browser),
	comments: () => listOpenComments(folderPath),
};
const run = commands[command ?? ""];
if (!run) {
	console.log("usage: open-design dev|check|render|comments <folder> [filter] [--layout] [--host <address>] [--port <number>] [--browser <path>]");
	process.exit(2);
}
await run();

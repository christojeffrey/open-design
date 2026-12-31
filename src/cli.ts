#!/usr/bin/env bun
/**
 * open-design open <folder>                show the folder as a tab in the app, or in `bun run dev` from a checkout; --port
 * open-design check <folder>               list problems; exit 1 on an error; --layout, --browser
 * open-design render <folder> [filter]     write PNGs of the frames to <folder>/out/; --browser
 * open-design comments <folder>            list the open comments of each page
 * open-design --version                    print the version
 * open-design app-server                   the server inside the app; --port
 */
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { version } from "../package.json";
import { listOpenComments } from "./commands/list-open-comments";
import { openFolder } from "./commands/open-folder";
import { renderPngs } from "./commands/render-pngs";
import { runAppServer } from "./commands/run-app-server";
import { runCheck } from "./commands/run-check";
import { expandHome, parsePortFlagOrExit } from "./server/utils";

const { values: flags, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		port: { type: "string" },
		browser: { type: "string" },
		layout: { type: "boolean", default: false },
		version: { type: "boolean", short: "v" },
	},
});
const [command, folder = ".", filter = ""] = positionals;
const expandedFolder = expandHome(folder);
const folderPath = resolve(expandedFolder);
const port = parsePortFlagOrExit(flags.port);

if (flags.version || command === "version") {
	console.log(version);
	process.exit(0);
}
const commands: Record<string, () => Promise<void>> = {
	open: () => openFolder(folderPath, port),
	check: () => runCheck({ folderPath, layout: flags.layout, browserPath: flags.browser }),
	render: () => renderPngs(folderPath, filter, flags.browser),
	comments: () => listOpenComments(folderPath),
	"app-server": () => runAppServer(port),
};
const run = commands[command ?? ""];
if (!run) {
	console.log("usage: open-design open|check|render|comments <folder> [filter] [--layout] [--port <number>] [--browser <path>]");
	process.exit(2);
}
await run();

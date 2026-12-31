import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import type { TabsMessage } from "../src/core/protocol";
import { findDevServerPort, saveDevServerPort } from "../src/server/dev-server";
import { openFolderInRunningServer } from "../src/server/join-server";
import { serveFolder, startServer } from "../src/server/server";

const CLI = join(import.meta.dir, "../src/cli.ts");

const COMPONENTS = `<Component name="Box">
	<Prop name="space" default="4" />
	<div class="p-{{space}}" />
</Component>
`;

const pageWithBox = (space: number) => `<Frame id="home" name="Home" x={0} y={0} w={400} h={300}>
	<Box space="${space}" />
</Frame>
`;

let stop = () => {};
afterEach(() => stop());

async function startOnFolder(page: string) {
	const folder = mkdtempSync(join(tmpdir(), "open-design-"));
	writeFileSync(join(folder, "components.design.jsx"), COMPONENTS);
	writeFileSync(join(folder, "home.design.jsx"), page);
	const server = await serveFolder(folder);
	stop = server.stop;
	return server;
}

async function servedCss(url: string): Promise<string> {
	const response = await fetch(`${url}/api/css`);
	return response.text();
}

describe("server CSS", () => {
	test("has the classes that only a rendered frame has", async () => {
		const server = await startOnFolder(pageWithBox(13));
		await server.framesScanned();
		expect(await servedCss(server.url)).toContain(".p-13 {");
	});

	test("adds the classes of a frame that a save changes", async () => {
		const server = await startOnFolder(pageWithBox(13));
		await fetch(`${server.url}/api/page/home`, { method: "PUT", body: pageWithBox(17) });
		await server.framesScanned();
		expect(await servedCss(server.url)).toContain(".p-17 {");
	});
});

/** A port that was free a moment ago. */
function findFreePort(): number {
	const probe = Bun.serve({ port: 0, fetch: () => new Response() });
	const { port = 0 } = probe;
	probe.stop(true);
	return port;
}

function startAppServer(folder: string) {
	const port = findFreePort();
	const appServer = Bun.spawn([process.execPath, CLI, "app-server", "--port", String(port)], { cwd: folder, stdin: "pipe", stdout: "pipe", stderr: "ignore" });
	stop = () => appServer.kill();
	const reader = appServer.stdout.getReader();
	const unreadLines: string[] = [];
	const readMessage = async () => {
		if (unreadLines.length === 0) {
			const { value } = await reader.read();
			const lines = new TextDecoder().decode(value).trim().split("\n");
			unreadLines.push(...lines);
		}
		return JSON.parse(unreadLines.shift() ?? "");
	};
	return { appServer, port, readMessage };
}

describe("app server", () => {
	test("tells the app about open folders and the folder picker, and stops when the app is gone", async () => {
		const folder = makeRepository("shop", 13);
		const { appServer, port, readMessage } = startAppServer(folder);
		expect(await readMessage()).toEqual({ type: "folders", folders: [] });
		await openFolderInRunningServer(port, { path: folder });
		expect(await readMessage()).toEqual({ type: "folders", folders: [{ name: "shop", path: folder }] });
		expect(await readMessage()).toEqual({ type: "folder-opened", name: "shop" });
		await fetch(`http://localhost:${port}/pick-folder`, { method: "POST" });
		expect(await readMessage()).toEqual({ type: "pick-folder" });
		await fetch(`http://localhost:${port}/shop/api/close`, { method: "POST" });
		expect(await readMessage()).toEqual({ type: "folders", folders: [] });
		appServer.stdin.end();
		expect(await appServer.exited).toBe(0);
	}, 30_000);

	test("serves the script and style of its pages when it runs outside the checkout", async () => {
		const folder = makeRepository("shop", 13);
		const { port, readMessage } = startAppServer(folder);
		await readMessage();
		await openFolderInRunningServer(port, { path: folder });
		const url = `http://localhost:${port}/shop/`;
		for (const page of [url, `${url}editor`]) {
			const html = await (await fetch(page)).text();
			const assets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map((match) => match[1]);
			expect(assets).toHaveLength(2);
			for (const asset of assets) expect((await fetch(new URL(asset, url))).status).toBe(200);
		}
	}, 30_000);
});

describe("dev server", () => {
	test("a saved port that another checkout now uses is not found", async () => {
		const server = await startServer({ port: 0, watchFiles: false });
		stop = server.stop;
		const stoppedCheckout = mkdtempSync(join(tmpdir(), "open-design-"));
		saveDevServerPort(stoppedCheckout, server.port);
		expect(await findDevServerPort(stoppedCheckout)).toBeNull();
	});

	test("the server says which checkout it runs from", async () => {
		const server = await startServer({ port: 0, watchFiles: false });
		stop = server.stop;
		const response = await fetch(`${server.url}/checkout`);
		expect(await response.json()).toEqual({ checkout: join(import.meta.dir, "..") });
	});
});

/** A repository with one design folder, as in `~/projects/<name>/design`. */
function makeRepository(name: string, space: number): string {
	const temporaryFolder = realpathSync(tmpdir());
	const repository = join(mkdtempSync(join(temporaryFolder, "open-design-")), name);
	const folder = join(repository, "design");
	mkdirSync(join(repository, ".git"), { recursive: true });
	mkdirSync(folder);
	writeFileSync(join(folder, "components.design.jsx"), COMPONENTS);
	writeFileSync(join(folder, "home.design.jsx"), pageWithBox(space));
	return folder;
}

async function startOnRepository(name: string, options: { watchFiles?: boolean } = {}) {
	const server = await startServer({ port: 0, watchFiles: false, ...options });
	stop = server.stop;
	await server.openFolder(makeRepository(name, 13));
	return server;
}

function readTabs(serverUrl: string): Promise<TabsMessage> {
	return new Promise((resolve, reject) => {
		const socket = new WebSocket(`${serverUrl.replace("http", "ws")}/ws`);
		socket.onerror = reject;
		socket.onmessage = (event) => {
			resolve(JSON.parse(String(event.data)));
			socket.close();
		};
	});
}

async function readTabNames(serverUrl: string): Promise<string[]> {
	return (await readTabs(serverUrl)).folders.map((folder) => folder.name);
}

describe("several folders", () => {
	test("a second folder joins the running server and keeps its own pages", async () => {
		const server = await startOnRepository("shop");
		const opened = await openFolderInRunningServer(server.port, { path: makeRepository("warehouse", 17) });
		expect(opened).toEqual({ name: "warehouse" });
		expect(await readTabNames(server.url)).toEqual(["shop", "warehouse"]);

		await fetch(`${server.url}/warehouse/api/page/home`, { method: "PUT", body: pageWithBox(19) });

		expect(await (await fetch(`${server.url}/warehouse/api/project`)).text()).toContain('space=\\"19\\"');
		expect(await (await fetch(`${server.url}/shop/api/project`)).text()).toContain('space=\\"13\\"');
	});

	test("the same folder opens one time, and two repositories with one name get two names", async () => {
		const server = await startOnRepository("shop");
		const otherShop = makeRepository("shop", 17);
		await openFolderInRunningServer(server.port, { path: otherShop });
		await openFolderInRunningServer(server.port, { path: otherShop });
		expect(await readTabNames(server.url)).toEqual(["shop", "shop-design"]);
	});

	test("a path that is not a folder gives an error and no tab", async () => {
		const server = await startOnRepository("shop");
		expect(await openFolderInRunningServer(server.port, { path: "/no/such/folder" })).toEqual({ error: "There is no folder /no/such/folder" });
		expect(await readTabNames(server.url)).toEqual(["shop"]);
	});

	test("a closed folder is no longer served, and the others are", async () => {
		const server = await startOnRepository("shop");
		await openFolderInRunningServer(server.port, { path: makeRepository("warehouse", 17) });
		await fetch(`${server.url}/shop/api/close`, { method: "POST" });
		expect((await fetch(`${server.url}/shop/api/project`)).status).toBe(404);
		expect((await fetch(`${server.url}/warehouse/api/project`)).status).toBe(200);
	});

	test("a folder that is deleted from the disk closes, and the others stay", async () => {
		const server = await startOnRepository("shop", { watchFiles: true });
		const warehouse = makeRepository("warehouse", 17);
		await openFolderInRunningServer(server.port, { path: warehouse });
		rmSync(warehouse, { recursive: true });
		await Bun.sleep(1000);
		expect(await readTabNames(server.url)).toEqual(["shop"]);
	});

	test("one folder opens one time through a link too", async () => {
		const server = await startOnRepository("shop");
		const warehouse = makeRepository("warehouse", 17);
		const link = join(dirname(warehouse), "link");
		symlinkSync(warehouse, link);
		await openFolderInRunningServer(server.port, { path: warehouse });
		expect(await openFolderInRunningServer(server.port, { path: link })).toEqual({ name: "warehouse" });
		expect(await readTabNames(server.url)).toEqual(["shop", "warehouse"]);
	});

	test("another website cannot delete, rename or save a page, and our own page can", async () => {
		const server = await startServer({ port: 0, watchFiles: false });
		stop = server.stop;
		const folder = makeRepository("shop", 13);
		await server.openFolder(folder);
		const pageUrl = `${server.url}/shop/api/page/home`;
		const foreign = { origin: "https://example.com" };
		expect((await fetch(`${pageUrl}/delete`, { method: "POST", headers: foreign })).status).toBe(404);
		expect((await fetch(`${pageUrl}/rename`, { method: "POST", headers: foreign, body: JSON.stringify({ to: "stolen" }) })).status).toBe(404);
		expect((await fetch(pageUrl, { method: "PUT", headers: foreign, body: "" })).status).toBe(404);
		expect(existsSync(join(folder, "home.design.jsx"))).toBe(true);
		expect((await fetch(`${pageUrl}/delete`, { method: "POST", headers: { origin: server.url } })).status).toBe(200);
		expect(existsSync(join(folder, "home.design.jsx"))).toBe(false);
	});

	test("a font of the app's CSS loads under the folder's URL", async () => {
		const folder = makeRepository("shop", 13);
		writeFileSync(join(folder, "app.css"), '@import "tailwindcss";\n@font-face { font-family: Shop; src: url("./shop.woff2"); }\n');
		writeFileSync(join(folder, "shop.woff2"), "font bytes");
		writeFileSync(join(folder, "design.config.json"), JSON.stringify({ css: join(folder, "app.css") }));
		const server = await serveFolder(folder);
		stop = server.stop;
		const fontUrl = /url\(["']?([^"')]*shop\.woff2)/.exec(await servedCss(server.url))?.[1] ?? "";
		const response = await fetch(new URL(fontUrl, `${server.url}/api/css`));
		expect(await response.text()).toBe("font bytes");
	});

	test("the open command takes a relative folder, and fails for a missing one", async () => {
		const server = await startOnRepository("shop");
		const warehouse = makeRepository("warehouse", 17);
		const runOpen = async (folder: string) => {
			const command = Bun.spawn([process.execPath, CLI, "open", folder, "--port", String(server.port)], { cwd: dirname(warehouse), stdout: "pipe", stderr: "ignore" });
			const output = await new Response(command.stdout).text();
			return { exitCode: await command.exited, output };
		};
		expect(await runOpen(basename(warehouse))).toEqual({ exitCode: 0, output: `Opened warehouse: ${server.url}/warehouse/\n` });
		expect((await runOpen("missing")).exitCode).toBe(1);
		expect(await readTabNames(server.url)).toEqual(["shop", "warehouse"]);
	});

	test("a website that points its own domain name at this machine gets nothing", async () => {
		const server = await startOnRepository("shop");
		const headers = { host: "evil.example", origin: "http://evil.example" };
		expect((await fetch(`${server.url}/shop/api/project`, { headers })).status).toBe(404);
		expect((await fetch(`${server.url}/checkout`, { headers })).status).toBe(404);
		expect((await fetch(`${server.url}/shop/api/page/home`, { method: "PUT", headers, body: "" })).status).toBe(404);
	});

	test("a page file that cannot be read does not stop the server", async () => {
		const folder = makeRepository("shop", 13);
		const { appServer, port, readMessage } = startAppServer(folder);
		await readMessage();
		await openFolderInRunningServer(port, { path: folder });
		mkdirSync(join(folder, "draft.design.jsx"));
		await Bun.sleep(1000);
		expect(appServer.exitCode).toBeNull();
		expect((await fetch(`http://localhost:${port}/shop/api/project`)).status).toBe(200);
	}, 30_000);

	test("another website cannot open a folder", async () => {
		const server = await startOnRepository("shop");
		const body = JSON.stringify({ path: makeRepository("warehouse", 17) });
		const response = await fetch(`${server.url}/folders`, { method: "POST", body, headers: { origin: "https://example.com" } });
		expect(response.status).toBe(404);
		expect(await readTabNames(server.url)).toEqual(["shop"]);
	});
});

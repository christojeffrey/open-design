import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server/server";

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
	const server = await startServer({ root: folder, port: 0, watchFiles: false });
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

describe("editor page", () => {
	test("loads its script and style when the CLI runs outside the checkout", async () => {
		const folder = mkdtempSync(join(tmpdir(), "open-design-"));
		writeFileSync(join(folder, "home.design.jsx"), pageWithBox(13));
		const cli = Bun.spawn([process.execPath, CLI, "dev", "."], { cwd: folder, env: { ...process.env, PORT: "0" }, stdout: "pipe", stderr: "ignore" });
		stop = () => cli.kill();
		const reader = cli.stdout.getReader();
		const url = /http:\S+/.exec(new TextDecoder().decode((await reader.read()).value))?.[0] ?? "";
		const html = await (await fetch(url)).text();
		const assets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map((match) => match[1]);
		expect(assets).toHaveLength(2);
		for (const asset of assets) expect((await fetch(new URL(asset, url))).status).toBe(200);
	}, 30_000);
});

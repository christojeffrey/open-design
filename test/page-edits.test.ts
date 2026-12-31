import { getDefaultStore } from "jotai";
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { elementText, nodeAt } from "../src/core/parse";
import { paste } from "../src/editor/clipboard-actions";
import { receivePageText, edit, loadProject, removePage, saveComments, undo } from "../src/editor/page-edits";
import { currentPageAtom, pagesAtom, saveStateAtom, selectedPathsAtom } from "../src/editor/project.atoms";

const SOURCE = '<Frame id="home" name="Home" x={0} y={0} w={400} h={300}>\n\t<div>One</div>\n\t<div>Two</div>\n</Frame>\n';

const store = getDefaultStore();
const firstPageText = () => store.get(pagesAtom).find((page) => page.name === "first")?.text;
const realFetch = globalThis.fetch;
afterAll(() => {
	globalThis.fetch = realFetch;
});

// Loading also empties the undo history and the saves that wait for their echo.
beforeEach(() => {
	globalThis.fetch = Object.assign(async () => new Response(), { preconnect: () => {} });
	const pages = ["first", "second"].map((name) => ({ name, text: SOURCE }));
	loadProject({ root: "", cssError: null, cssVersion: 0, author: "", pages, comments: [] });
});

describe("a change made outside the editor", () => {
	test("keeps a multi-selection when another page is deleted", () => {
		store.set(selectedPathsAtom, ["0.0", "0.1"]);

		removePage("second");

		expect(store.get(selectedPathsAtom)).toEqual(["0.0", "0.1"]);
	});
});

describe("undo after a change made outside the editor", () => {
	test("removes only the outside change, then the edit before it", () => {
		const edited = SOURCE.replace("One", "1");
		edit(() => edited);
		receivePageText("first", edited.replace("Two", "2"));

		undo();
		expect(firstPageText()).toBe(edited);
		undo();
		expect(firstPageText()).toBe(SOURCE);
	});
});

describe("the server sending a save back", () => {
	test("does not revert the edit made after that save", () => {
		const firstSave = SOURCE.replace("One", "1");
		const secondSave = SOURCE.replace("One", "11");
		edit(() => firstSave);
		edit(() => secondSave);

		receivePageText("first", firstSave);

		expect(firstPageText()).toBe(secondSave);
	});

	test("applies a later outside change whose text equals that save", () => {
		const firstSave = SOURCE.replace("One", "1");
		const secondSave = SOURCE.replace("One", "11");
		edit(() => firstSave);
		receivePageText("first", firstSave);
		edit(() => secondSave);
		receivePageText("first", secondSave);

		receivePageText("first", firstSave);

		expect(firstPageText()).toBe(firstSave);
	});
});

describe("a page that could not be saved", () => {
	test("still shows as not saved after a comment is saved, until the page is saved", async () => {
		const failingFetch = async (url: string | URL | Request) => new Response(null, { status: url === "api/page/first" ? 500 : 200 });
		globalThis.fetch = Object.assign(failingFetch, { preconnect: () => {} });
		edit(() => SOURCE.replace("One", "1"));
		await saveComments("first", "A comment");
		expect(store.get(saveStateAtom).status).toBe("error");

		globalThis.fetch = Object.assign(async () => new Response(), { preconnect: () => {} });
		edit(() => SOURCE.replace("One", "11"));
		await saveComments("first", "Another comment");
		expect(store.get(saveStateAtom).status).toBe("saved");
	});
});

describe("pasting plain text", () => {
	test("keeps & and braces, and opens as the same text in the editor", () => {
		store.set(selectedPathsAtom, ["0"]);

		paste("R&D <b> {x}");

		const designTree = store.get(currentPageAtom)?.designTree;
		const pasted = designTree && nodeAt(designTree, "0.2");
		expect(pasted && elementText(pasted)).toBe("R&D <b> {x}");
	});
});


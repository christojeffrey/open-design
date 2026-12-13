import { getDefaultStore } from "jotai";
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { loadPage } from "../src/core/project";
import { edit, externalPageChange, undo } from "../src/editor/page-edits";
import { pageNameAtom, pagesAtom, selectedAtom } from "../src/editor/project.atoms";

const SOURCE = '<Frame id="home" name="Home" x={0} y={0} w={400} h={300}>\n\t<div>One</div>\n\t<div>Two</div>\n</Frame>\n';

const store = getDefaultStore();
const firstPageText = () => store.get(pagesAtom).find((page) => page.name === "first")?.text;
const realFetch = globalThis.fetch;
afterAll(() => {
	globalThis.fetch = realFetch;
});

beforeEach(() => {
	globalThis.fetch = Object.assign(async () => new Response(), { preconnect: () => {} });
	const pages = [loadPage("first", SOURCE), loadPage("second", SOURCE)];
	store.set(pagesAtom, pages);
	store.set(pageNameAtom, "first");
	store.set(selectedAtom, []);
});

describe("a change made outside the editor", () => {
	test("keeps a multi-selection when another page is deleted", () => {
		store.set(selectedAtom, ["0.0", "0.1"]);

		externalPageChange("second", null);

		expect(store.get(selectedAtom)).toEqual(["0.0", "0.1"]);
	});
});

describe("undo after a change made outside the editor", () => {
	test("removes only the outside change, then the edit before it", () => {
		const edited = SOURCE.replace("One", "1");
		edit(() => edited);
		externalPageChange("first", edited.replace("Two", "2"));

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

		externalPageChange("first", firstSave);

		expect(firstPageText()).toBe(secondSave);
	});
});

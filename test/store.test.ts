import { describe, expect, test } from "bun:test";
import { buildProject, loadPage } from "../src/core/project";
import { externalPageChange, getState, setState } from "../src/editor/store";

const SOURCE = '<Frame id="home" name="Home" x={0} y={0} w={400} h={300}>\n\t<div>One</div>\n\t<div>Two</div>\n</Frame>\n';

describe("a change made outside the editor", () => {
	test("keeps a multi-selection when another page is deleted", () => {
		const pages = [loadPage("first", SOURCE), loadPage("second", SOURCE)];
		setState({ pages, project: buildProject(pages), page: "first" });
		setState({ selected: ["0.0", "0.1"] });

		externalPageChange("second", null);

		expect(getState().selected).toEqual(["0.0", "0.1"]);
	});
});

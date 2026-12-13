/** Commands on the pages of the folder: create, rename, duplicate and delete. */
import { getDefaultStore } from "jotai";
import { PAGE_NAME, PAGE_SUFFIX } from "../core/project";
import { externalPageChange } from "./page-edits";
import { pagesAtom, select } from "./project.atoms";
import { confirm, prompt, toast, toastFailure } from "./ui.atoms";

const NEW_PAGE = `<Section name="Main" x={0} y={0}>\n\t<Frame id="main" name="Main" x={0} y={0} w={1440} h={900} class="bg-background">\n\t</Frame>\n</Section>\n`;
const PAGE_NAME_RULE = "Use letters, digits, - and _";

/** Writes a new page file. With `open`, the editor shows the page. */
export async function createPage(name: string, text = NEW_PAGE, { open = true } = {}): Promise<void> {
	const response = await fetch(`/api/page/${name}`, { method: "PUT", body: text });
	if (!response.ok) return toast(`Cannot create ${name}: ${response.status}`, "error");
	externalPageChange(name, text);
	if (open) select(null, name);
}

export function newPage(): void {
	prompt({
		title: "New page",
		label: "File name",
		value: "",
		placeholder: "stock-count",
		submit: "Create page",
		onSubmit: (name) => {
			if (!PAGE_NAME.test(name)) return PAGE_NAME_RULE;
			if (getDefaultStore().get(pagesAtom).some((page) => page.name === name)) return `A page ${name} exists`;
			createPage(name).catch(toastFailure);
			return null;
		},
	});
}

export function renamePage(name: string): void {
	prompt({
		title: "Rename page",
		label: "File name",
		value: name,
		submit: "Rename",
		onSubmit: (to) => {
			if (to === name) return null;
			if (!PAGE_NAME.test(to)) return PAGE_NAME_RULE;
			if (getDefaultStore().get(pagesAtom).some((page) => page.name === to)) return `A page ${to} exists`;
			fetch(`/api/page/${name}/rename`, { method: "POST", body: JSON.stringify({ to }) }).then(async (response) => {
				if (!response.ok) return toast(await response.text(), "error");
				const text = getDefaultStore().get(pagesAtom).find((page) => page.name === name)?.text ?? "";
				externalPageChange(to, text);
				externalPageChange(name, null);
				select(null, to);
			}).catch(toastFailure);
			return null;
		},
	});
}

export function duplicatePage(name: string): void {
	const page = getDefaultStore().get(pagesAtom).find((candidate) => candidate.name === name);
	if (!page) return;
	let suffix = 2;
	while (getDefaultStore().get(pagesAtom).some((candidate) => candidate.name === `${name}-${suffix}`)) suffix++;
	createPage(`${name}-${suffix}`, page.text).catch(toastFailure);
}

export function deletePage(name: string): void {
	const page = getDefaultStore().get(pagesAtom).find((candidate) => candidate.name === name);
	confirm({
		title: `Delete ${name}?`,
		message: `This deletes ${name}${PAGE_SUFFIX} and its ${page?.frames.length ?? 0} frames from the folder. Only git or a backup can bring it back.`,
		submit: "Delete page",
		danger: true,
		onSubmit: () => {
			fetch(`/api/page/${name}/delete`, { method: "POST" }).then(async (response) => {
				if (!response.ok) return toast(await response.text(), "error");
				externalPageChange(name, null);
			}).catch(toastFailure);
		},
	});
}

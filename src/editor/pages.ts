import { DEFAULT_FRAME_SIZE } from "../core/frames";
import { PAGE_NAME_PATTERN, pageFileName } from "../core/project";
import { firstFreeSuffix } from "../core/utils";
import { receivePageText, removePage } from "./page-edits";
import { findPage, showPage } from "./project.atoms";
import { confirm, prompt, toast, toastFailure, toastResponse } from "./ui.atoms";

const NEW_PAGE = `<Section name="Main" x={0} y={0}>\n\t<Frame id="main" name="Main" x={0} y={0} w={${DEFAULT_FRAME_SIZE.w}} h={${DEFAULT_FRAME_SIZE.h}} class="bg-background">\n\t</Frame>\n</Section>\n`;
// The server takes a page name that matches PAGE_NAME_PATTERN, in `/api/page/:name` and its rename route.
const PAGE_NAME_RULE = "Use letters, digits, - and _";

export async function createPage(pageName: string, text = NEW_PAGE, { open = true } = {}): Promise<void> {
	const response = await fetch(`/api/page/${pageName}`, { method: "PUT", body: text });
	if (!response.ok) return toast(`Cannot create ${pageName}: ${response.status}`, "error");
	receivePageText(pageName, text);
	if (open) showPage(pageName);
}

export function newPage(): void {
	prompt({
		title: "New page",
		label: "File name",
		value: "",
		placeholder: "stock-count",
		submit: "Create page",
		onSubmit: (pageName) => {
			if (!PAGE_NAME_PATTERN.test(pageName)) return PAGE_NAME_RULE;
			if (findPage(pageName)) return `A page ${pageName} exists`;
			createPage(pageName).catch(toastFailure);
			return null;
		},
	});
}

export function renamePage(pageName: string): void {
	prompt({
		title: "Rename page",
		label: "File name",
		value: pageName,
		submit: "Rename",
		onSubmit: (newPageName) => {
			if (newPageName === pageName) return null;
			if (!PAGE_NAME_PATTERN.test(newPageName)) return PAGE_NAME_RULE;
			if (findPage(newPageName)) return `A page ${newPageName} exists`;
			const body = JSON.stringify({ to: newPageName });
			fetch(`/api/page/${pageName}/rename`, { method: "POST", body }).then(async (response) => {
				if (!response.ok) return toastResponse(response);
				const text = findPage(pageName)?.text ?? "";
				receivePageText(newPageName, text);
				removePage(pageName);
				showPage(newPageName);
			}).catch(toastFailure);
			return null;
		},
	});
}

export function duplicatePage(pageName: string): void {
	const page = findPage(pageName);
	if (!page) return;
	const suffix = firstFreeSuffix(2, (candidate) => findPage(`${pageName}-${candidate}`) !== undefined);
	createPage(`${pageName}-${suffix}`, page.text).catch(toastFailure);
}

export function deletePage(pageName: string): void {
	const frameCount = findPage(pageName)?.frames.length ?? 0;
	const fileName = pageFileName(pageName);
	confirm({
		title: `Delete ${pageName}?`,
		message: `This deletes ${fileName} and its ${frameCount} frames from the folder. Only git or a backup can bring it back.`,
		submit: "Delete page",
		danger: true,
		onSubmit: () => {
			fetch(`/api/page/${pageName}/delete`, { method: "POST" }).then(async (response) => {
				if (!response.ok) return toastResponse(response);
				removePage(pageName);
			}).catch(toastFailure);
		},
	});
}

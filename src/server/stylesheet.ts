import { componentKey } from "../core/frames";
import { type Project, componentsText, renderComponentHtml, renderFrameHtml } from "../core/project";
import { frameMarkup } from "../core/render";
import { systemCss } from "../core/tokens";
import { errorMessage } from "../core/utils";
import { type CssCompiler, createCssCompiler } from "./css";
import type { DesignFolder } from "./design-folder";

export type Stylesheet = Awaited<ReturnType<typeof createStylesheet>>;

const NO_CSS_PATH = null;

export async function createStylesheet(cssPath: string | null, folder: DesignFolder, onChange: (version: number, error: string | null) => void) {
	let cssCompiler: CssCompiler;
	let compiledSystemCss = "";
	let cssError: string | null = null;
	const makeCompiler = async (systemPageCss: string) => {
		try {
			cssCompiler = await createCssCompiler(cssPath, systemPageCss);
			cssError = null;
		} catch (error) {
			const message = errorMessage(error);
			cssError = `Cannot compile the CSS: ${message}`;
			cssCompiler = await createCssCompiler(cssPath).catch(() => createCssCompiler(NO_CSS_PATH));
		}
		compiledSystemCss = systemPageCss;
	};
	const { system: firstSystem } = folder.project();
	const firstSystemCss = systemCss(firstSystem);
	await makeCompiler(firstSystemCss);

	let css = "";
	// A cached /api/css?v= from an earlier run must never be reused, so the version starts at the current time.
	let cssVersion = Date.now();
	/** Tailwind keeps each class that it was given, so a build adds the classes of `contents` to the CSS. */
	const buildCss = (contents: string[]) => {
		const builtCss = cssCompiler.build(contents);
		if (builtCss === css) return;
		css = builtCss;
		cssVersion++;
		onChange(cssVersion, cssError);
	};

	/** The keys of the frames and component sets whose rendered HTML the compiler has, for the components in `scannedComponentsText`. */
	let scannedKeys = new Set<string>();
	let scannedComponentsText = "";
	let scanRun = 0;
	let framesScanned = Promise.resolve();
	const scan = async (run: number, project: Project) => {
		const currentComponentsText = componentsText(project);
		if (currentComponentsText !== scannedComponentsText) {
			scannedKeys = new Set();
			scannedComponentsText = currentComponentsText;
		}
		const renders = renderJobs(project);
		const waitingJobs = renders.filter((job) => !scannedKeys.has(job.key));
		let index = 0;
		while (index < waitingJobs.length) {
			await Bun.sleep(0);
			if (run !== scanRun) return;
			const sliceEnd = performance.now() + 20;
			const renderedHtmls: string[] = [];
			for (; index < waitingJobs.length && performance.now() < sliceEnd; index++) {
				const job = waitingJobs[index];
				const html = job.render();
				renderedHtmls.push(html);
				scannedKeys.add(job.key);
			}
			buildCss(renderedHtmls);
		}
		const keys = renders.map((job) => job.key);
		scannedKeys = new Set(keys);
	};
	/**
	 * A rendered frame can have a class that no file has, from a {{prop}} value. Rendering every frame of a large folder
	 * takes seconds, so this scans the frames that changed in short slices after the CSS of the files is served.
	 */
	const scanRenderedFrames = () => {
		const run = ++scanRun;
		const project = folder.project();
		framesScanned = scan(run, project);
	};

	let latestBuild = Promise.resolve();
	const rebuild = (): Promise<void> => {
		latestBuild = latestBuild.then(async () => {
			const project = folder.project();
			const systemPageCss = systemCss(project.system);
			if (systemPageCss !== compiledSystemCss) {
				await makeCompiler(systemPageCss);
				scannedKeys = new Set();
			}
			// The project can change while the compiler is made.
			const { system } = folder.project();
			const textStyleClasses = system.textStyles.map((textStyle) => `type-${textStyle.name}`).join(" ");
			const pageTexts = folder.pageTexts().map((page) => page.text);
			buildCss([...pageTexts, textStyleClasses]);
			scanRenderedFrames();
		});
		return latestBuild;
	};
	await rebuild();

	return {
		rebuild,
		css: () => css,
		version: () => cssVersion,
		error: () => cssError,
		assetPath: (path: string) => cssCompiler.assetPath(path),
		/** Resolves when the CSS has the classes of every rendered frame, not only those of the files. */
		framesScanned: () => framesScanned,
	};
}

function renderJobs(project: Project): { key: string; render: () => string }[] {
	const frameJobs = project.pages.flatMap((page) =>
		page.frames.map((frame) => {
			const markup = frameMarkup(page.text, frame);
			return { key: `${page.name}\n${markup}`, render: () => renderFrameHtml(project, frame) };
		}),
	);
	const componentNames = [...project.components.keys()];
	const componentJobs = componentNames.map((name) => ({ key: componentKey(name), render: () => renderComponentHtml(project, name) }));
	return [...frameJobs, ...componentJobs];
}

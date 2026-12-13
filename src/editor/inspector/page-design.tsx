import { useAtomValue } from "jotai";
import { MOBILE_BREAKPOINT_WIDTH } from "../../core/frames";
import type { IconName } from "../../core/icons";
import { PAGE_SUFFIX } from "../../core/project";
import { SYSTEM_PAGE } from "../../core/tokens";
import { FRAME_PRESETS, addFrame } from "../insert-actions";
import { useColorTokens } from "../palette";
import { type BooleanPreference, preferencesAtom, setPreferences } from "../prefs.atoms";
import { currentPageAtom, projectAtom, select } from "../project.atoms";
import { addCollection, addTextStyle, importSystem, openOrCreateSystemPage } from "../system";
import { Checkbox, Icon, IconButton, PanelSection, Swatch, plural } from "../ui";
import { toastFailure } from "../ui.atoms";
import type { FeaturePageDesignProps } from "./page-design.types";

const TABLET_MAX_WIDTH = 1000;

const CANVAS_PREFERENCES: { key: BooleanPreference; label: string }[] = [
	{ key: "rulers", label: "Rulers" },
	{ key: "snap", label: "Snap to objects" },
	{ key: "layoutGrids", label: "Layout grids" },
	{ key: "pixelGrid", label: "Pixel grid at 800%" },
	{ key: "dotGrid", label: "Dot grid (always; it shows while you drag)" },
];

export function PageDesign() {
	const page = useAtomValue(currentPageAtom);
	if (!page) return null;
	if (page.name === SYSTEM_PAGE) return <SystemPageDesign />;
	return <FeaturePageDesign page={page} />;
}

function SystemPageDesign() {
	const { system } = useAtomValue(projectAtom);
	const collectionRows = system.collections.map((collection) => {
		const variableCount = plural(collection.variables.length, "variable");
		return { path: collection.path, name: collection.name, variableCount };
	});
	return (
		<>
			<PanelSection title="System" id="system">
				<p className="hint">Variables and text styles of the design. They compile to CSS after the project CSS, so a frame uses them as Tailwind classes.</p>
				<button type="button" className="btn wide" onClick={addCollection}>
					<Icon name="Plus" /> Collection
				</button>
				<button type="button" className="btn wide" onClick={addTextStyle}>
					<Icon name="Plus" /> Text style
				</button>
				<button type="button" className="btn wide" onClick={() => importSystem().catch(toastFailure)}>
					<Icon name="Download" /> Import from the project CSS
				</button>
			</PanelSection>
			<PanelSection title="Collections" id="collections">
				{collectionRows.map((row) => (
					<button key={row.path} type="button" className="list-btn" onClick={() => select(row.path)}>
						<Icon name="Layers" size={12} />
						{row.name}
						<span className="muted">{row.variableCount}</span>
					</button>
				))}
			</PanelSection>
		</>
	);
}

function FeaturePageDesign({ page }: FeaturePageDesignProps) {
	const preferences = useAtomValue(preferencesAtom);
	const colorTokens = useColorTokens();
	const presetRows = FRAME_PRESETS.map((preset) => {
		const icon = presetIcon(preset.w);
		return { preset, icon };
	});
	const openSystemPage = () => openOrCreateSystemPage().catch(toastFailure);
	return (
		<>
			<PanelSection title="Page" id="page">
				<div className="kv">
					<span>File</span>
					<span className="mono">
						{page.name}
						{PAGE_SUFFIX}
					</span>
					<span>Sections</span>
					<span>{page.sections.length}</span>
					<span>Frames</span>
					<span>{page.frames.length}</span>
				</div>
			</PanelSection>
			<PanelSection title="Add frame" id="addframe">
				<div className="preset-list">
					{presetRows.map(({ preset, icon }) => (
						<button key={preset.id} type="button" className="list-btn" onClick={() => addFrame(preset)}>
							<Icon name={icon} size={12} />
							{preset.label}
							<span className="muted">
								{preset.w} × {preset.h}
							</span>
						</button>
					))}
				</div>
			</PanelSection>
			<PanelSection title="Canvas" id="canvas">
				{CANVAS_PREFERENCES.map(({ key, label }) => (
					<Checkbox key={key} checked={preferences[key]} onChange={(checked) => setPreferences({ [key]: checked })}>
						{label}
					</Checkbox>
				))}
			</PanelSection>
			<PanelSection title="Colors" id="colors" actions={<IconButton icon="Settings2" title="Open the system page" onClick={openSystemPage} />}>
				<div className="swatch-grid">
					{colorTokens.map((colorToken) => (
						<span key={colorToken.name} title={`${colorToken.name}: ${colorToken.value}`}>
							<Swatch color={colorToken.value} size={18} />
						</span>
					))}
				</div>
			</PanelSection>
		</>
	);
}

function presetIcon(width: number): IconName {
	if (width < MOBILE_BREAKPOINT_WIDTH) return "Smartphone";
	return width < TABLET_MAX_WIDTH ? "Tablet" : "Monitor";
}

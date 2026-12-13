import { useAtomValue } from "jotai";
import { PAGE_SUFFIX } from "../../core/project";
import { SYSTEM_PAGE } from "../../core/tokens";
import { FRAME_PRESETS, addFrame } from "../actions";
import { usePalette } from "../palette";
import { prefsAtom, setPrefs } from "../prefs.atoms";
import { currentPageAtom, projectAtom, select } from "../project.atoms";
import { addCollection, addTextStyle, importSystem, openSystem } from "../system";
import { Icon, IconButton, PanelSection, Swatch, plural } from "../ui";
import { toastFailure } from "../ui.atoms";

export function PageDesign() {
	const page = useAtomValue(currentPageAtom);
	const prefs = useAtomValue(prefsAtom);
	const { system } = useAtomValue(projectAtom);
	const palette = usePalette();
	if (!page) return null;
	if (page.name === SYSTEM_PAGE) {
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
					{system.collections.map((collection) => (
						<button key={collection.path} type="button" className="list-btn" onClick={() => select(collection.path)}>
							<Icon name="Layers" size={12} />
							{collection.name}
							<span className="muted">{plural(collection.variables.length, "variable")}</span>
						</button>
					))}
				</PanelSection>
			</>
		);
	}
	const check = (key: keyof typeof prefs, label: string) => (
		<label className="check">
			<input type="checkbox" checked={Boolean(prefs[key])} onChange={(event) => setPrefs({ [key]: event.target.checked })} />
			{label}
		</label>
	);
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
					{FRAME_PRESETS.map((preset) => (
						<button key={preset.id} type="button" className="list-btn" onClick={() => addFrame(preset)}>
							<Icon name={preset.w < 600 ? "Smartphone" : preset.w < 1000 ? "Tablet" : "Monitor"} size={12} />
							{preset.label}
							<span className="muted">
								{preset.w} × {preset.h}
							</span>
						</button>
					))}
				</div>
			</PanelSection>
			<PanelSection title="Canvas" id="canvas">
				{check("rulers", "Rulers")}
				{check("snap", "Snap to objects")}
				{check("layoutGrids", "Layout grids")}
				{check("pixelGrid", "Pixel grid at 800%")}
				{check("dotGrid", "Dot grid (always; it shows while you drag)")}
			</PanelSection>
			<PanelSection title="Colors" id="colors" actions={<IconButton icon="Settings2" title="Open the system page" onClick={() => openSystem().catch(toastFailure)} />}>
				<div className="swatch-grid">
					{palette.map((token) => (
						<span key={token.name} title={`${token.name}: ${token.value}`}>
							<Swatch color={token.value} size={18} />
						</span>
					))}
				</div>
			</PanelSection>
		</>
	);
}
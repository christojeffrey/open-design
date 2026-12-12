import { PAGE_SUFFIX } from "../../core/project";
import { SYSTEM_PAGE } from "../../core/tokens";
import { FRAME_PRESETS, addFrame } from "../actions";
import { usePalette } from "../palette";
import { currentPage, select, setPrefs, useStore } from "../store";
import { addCollection, addTextStyle, importSystem, openSystem } from "../system";
import { Icon, IconButton, PanelSection, Swatch, plural } from "../ui";

export function PageDesign() {
	const page = useStore(currentPage);
	const prefs = useStore((s) => s.prefs);
	const system = useStore((s) => s.project.system);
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
					<button type="button" className="btn wide" onClick={importSystem}>
						<Icon name="Download" /> Import from the project CSS
					</button>
				</PanelSection>
				<PanelSection title="Collections" id="collections">
					{system.collections.map((c) => (
						<button key={c.path} type="button" className="list-btn" onClick={() => select(c.path)}>
							<Icon name="Layers" size={12} />
							{c.name}
							<span className="muted">{plural(c.variables.length, "variable")}</span>
						</button>
					))}
				</PanelSection>
			</>
		);
	}
	const check = (key: keyof typeof prefs, label: string) => (
		<label className="check">
			<input type="checkbox" checked={Boolean(prefs[key])} onChange={(e) => setPrefs({ [key]: e.target.checked })} />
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
					{FRAME_PRESETS.map((p) => (
						<button key={p.id} type="button" className="list-btn" onClick={() => addFrame(p)}>
							<Icon name={p.w < 600 ? "Smartphone" : p.w < 1000 ? "Tablet" : "Monitor"} size={12} />
							{p.label}
							<span className="muted">
								{p.w} × {p.h}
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
			<PanelSection title="Colors" id="colors" actions={<IconButton icon="Settings2" title="Open the system page" onClick={openSystem} />}>
				<div className="swatch-grid">
					{palette.map((t) => (
						<span key={t.name} title={`${t.name}: ${t.value}`}>
							<Swatch color={t.value} size={18} />
						</span>
					))}
				</div>
			</PanelSection>
		</>
	);
}
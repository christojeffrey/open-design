import { escapeHtml } from "./render";
import { ACCENT_COLOR, type Collection, type System, type TextStyle, type Variable } from "./tokens";

/** The `data-node` of the text styles board when there is no text style. */
export const TEXT_STYLES_BOARD_PATH = "text-styles";

const BOARD_STYLE = "font-family:Inter,ui-sans-serif,system-ui,sans-serif;font-size:12px;color:#1e1e1e;background:#fff;padding:24px;display:inline-flex;flex-direction:column;gap:12px;min-width:480px";
const HEAD_STYLE = "font-size:11px;color:#8a8a8a;text-transform:uppercase;letter-spacing:.04em";

export function renderCollectionBoard(collection: Collection): string {
	const columnCount = collection.modes.length;
	const modeHeads = collection.modes.map((mode) => `<span>${escapeHtml(mode)}</span>`).join("");
	const gridColumnsStyle = gridColumns(columnCount);
	const head = `<div style="display:grid;${gridColumnsStyle};gap:12px;${HEAD_STYLE}"><span>Name</span>${modeHeads}</div>`;
	const rows = collection.variables.map((variable) => variableRowHtml(variable, collection.modes)).join("");
	const emptyNoteHtml = collection.variables.length ? "" : `<div style="color:#8a8a8a">No variables. Add one in the inspector.</div>`;
	const name = escapeHtml(collection.name);
	return `<div data-node="${collection.path}" style="${BOARD_STYLE}"><div style="font-size:15px;font-weight:600">${name}</div>${head}${rows}${emptyNoteHtml}</div>`;
}

export function renderTextStylesBoard(system: System): string {
	const rows = system.textStyles.map(textStyleRowHtml).join("");
	const path = system.textStyles[0]?.path ?? TEXT_STYLES_BOARD_PATH;
	return `<div data-node="${path}" style="${BOARD_STYLE};min-width:760px"><div style="font-size:15px;font-weight:600">Text styles</div>${rows || `<div style="color:#8a8a8a">No text styles yet.</div>`}</div>`;
}

function gridColumns(modeCount: number): string {
	return `grid-template-columns:220px repeat(${modeCount},180px)`;
}

function variableRowHtml(variable: Variable, modes: string[]): string {
	const cells = modes.map((mode) => variableCellHtml(variable, mode)).join("");
	const name = escapeHtml(variable.name);
	const type = escapeHtml(variable.type);
	const gridColumnsStyle = gridColumns(modes.length);
	return `<div data-node="${variable.path}" style="display:grid;${gridColumnsStyle};gap:12px;align-items:center;padding:6px 8px;margin:0 -8px;border-radius:6px"><span style="font-weight:500">${name}<span style="color:#aaa;font-weight:400;margin-left:6px">${type}</span></span>${cells}</div>`;
}

function variableCellHtml(variable: Variable, mode: string): string {
	const value = escapeHtml(variable.values[mode] ?? "");
	let preview = "";
	if (variable.type === "color") preview = `<span style="width:28px;height:28px;border-radius:6px;flex:none;box-shadow:inset 0 0 0 1px rgb(0 0 0/.1);background:${value}"></span>`;
	if (variable.type === "length") preview = `<span style="height:12px;flex:none;border-radius:2px;background:${ACCENT_COLOR};width:min(120px, ${value})"></span>`;
	if (variable.type === "font") preview = `<span style="font-family:${value};font-size:18px;flex:none">Ag</span>`;
	return `<span style="display:flex;align-items:center;gap:8px;min-width:0">${preview}<span style="font-family:ui-monospace,monospace;font-size:10.5px;color:#666;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${value}</span></span>`;
}

function textStyleRowHtml(textStyle: TextStyle): string {
	const name = escapeHtml(textStyle.name);
	const classes = escapeHtml(textStyle.classes);
	return `<div data-node="${textStyle.path}" style="display:grid;grid-template-columns:200px 1fr;gap:16px;align-items:baseline;padding:8px;margin:0 -8px;border-radius:6px"><span><span style="font-weight:500">${name}</span><br><span style="font-family:ui-monospace,monospace;font-size:10.5px;color:#888">${classes}</span></span><span class="type-${name}">The quick brown fox jumps over the lazy dog</span></div>`;
}

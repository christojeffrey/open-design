import { getDefaultStore } from "jotai";
import { useState } from "react";
import { type PropertyId, parseColor, readProperty, spacingClass, spacingPx, writeProperty } from "../../core/classes";
import { nodeClasses, removeAttribute, setAttribute, setClasses } from "../../core/edit";
import type { AttributeValue, Path } from "../../core/parse";
import { pageNode } from "../actions";
import { type ColorToken, tokenColor } from "../palette";
import { edit } from "../page-edits";
import { currentPageAtom } from "../project.atoms";
import { Icon, type IconName, NumberInput, Popover, Swatch } from "../ui";

export function editClasses(paths: Path[], change: (classes: string[]) => string[]): void {
	const page = getDefaultStore().get(currentPageAtom);
	edit((text) => {
		let next = text;
		for (const path of paths) {
			const node = pageNode(path, page);
			if (node) next = setClasses(next, path, change(nodeClasses(node)));
		}
		return next;
	});
}

export function setProperty(paths: Path[], id: PropertyId, value: string | null): void {
	editClasses(paths, (classes) => writeProperty(classes, id, value));
}

export function setOrRemove(path: Path, name: string, value: AttributeValue | null, page?: string) {
	edit((text) => (value === null || value === "" ? removeAttribute(text, path, name) : setAttribute(text, path, name, value)), page);
}

// ── Small parts ─────────────────────────────────────────────────

export function Row({ children, className }: { children: React.ReactNode; className?: string }) {
	return <div className={`row${className ? ` ${className}` : ""}`}>{children}</div>;
}

export function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
	return (
		<label className="labeled">
			<span>{label}</span>
			{children}
		</label>
	);
}

export function ColorField({ classes, prefix, id, paths, palette }: { classes: string[]; prefix: string; id: PropertyId; paths: Path[]; palette: ColorToken[] }) {
	const [anchor, setAnchor] = useState<DOMRect | null>(null);
	const current = readProperty(classes, id);
	const color = parseColor(current);
	const swatch = tokenColor(palette, color?.token);
	return (
		<Row className="color-row">
			<button type="button" className="color-btn" onClick={(event) => setAnchor(event.currentTarget.getBoundingClientRect())} title={current ?? "Pick a color"}>
				<Swatch color={swatch} />
				<span className="color-name">{color ? color.token : id === "textColor" ? "Inherit" : "None"}</span>
			</button>
			<NumberInput
				label={<Icon name="Blend" size={12} />}
				title="Opacity of the color, in %"
				value={color ? (color.alpha ?? 100) : null}
				min={0}
				suffix="%"
				onCommit={(alpha) => color && setProperty(paths, id, `${prefix}-${color.token}${alpha >= 100 ? "" : `/${Math.min(100, alpha)}`}`)}
			/>
			{anchor && (
				<ColorPicker
					anchor={anchor}
					palette={palette}
					current={color?.token}
					onClose={() => setAnchor(null)}
					onPick={(token) => {
						setProperty(paths, id, `${prefix}-${token}${color?.alpha ? `/${color.alpha}` : ""}`);
						setAnchor(null);
					}}
				/>
			)}
		</Row>
	);
}

function ColorPicker({ anchor, palette, current, onPick, onClose }: { anchor: DOMRect; palette: ColorToken[]; current?: string; onPick: (token: string) => void; onClose: () => void }) {
	const [query, setQuery] = useState("");
	const [hex, setHex] = useState("#");
	const list = palette.filter((token) => token.name.includes(query.toLowerCase()));
	return (
		<Popover anchor={anchor} onClose={onClose} width={248}>
			<input className="input" autoFocus placeholder="Search colors…" aria-label="Search colors" value={query} onChange={(event) => setQuery(event.target.value)} />
			<div className="color-list">
				{["white", "black", "transparent"].map((keyword) => (
					<button key={keyword} type="button" className={`color-option${current === keyword ? " on" : ""}`} onClick={() => onPick(keyword)}>
						<Swatch color={keyword} />
						{keyword}
					</button>
				))}
				{list.map((token) => (
					<button key={token.name} type="button" className={`color-option${current === token.name ? " on" : ""}`} onClick={() => onPick(token.name)} title={token.value}>
						<Swatch color={token.value} />
						{token.name}
					</button>
				))}
				{palette.length === 0 && <div className="muted pad">The project CSS has no color tokens.</div>}
			</div>
			<form
				className="row"
				onSubmit={(event) => {
					event.preventDefault();
					if (/^#[0-9a-f]{3,8}$/i.test(hex)) onPick(`[${hex}]`);
				}}
			>
				<input className="input mono" aria-label="Custom hex color" value={hex} onChange={(event) => setHex(event.target.value)} />
				<button type="submit" className="btn">
					Use
				</button>
			</form>
		</Popover>
	);
}

/** A pixel field for a spacing class: 16 writes `gap-4`, 13 writes `gap-[13px]`, 0 removes the class. */
export function SpacingField({ id, prefix, icon, classes, paths }: { id: PropertyId; prefix: string; icon: IconName; classes: string[]; paths: Path[] }) {
	const current = readProperty(classes, id);
	return (
		<NumberInput
			label={<Icon name={icon} size={12} />}
			title={current ?? `${prefix}-0`}
			value={spacingPx(current) ?? 0}
			min={0}
			onCommit={(px) => setProperty(paths, id, px === 0 ? null : spacingClass(prefix, px))}
		/>
	);
}

export type Choice = { value: string; label: string };

/** A select of the classes of one property, with an icon. The first choice is the default and removes the class. */
export function ChoiceField({ id, icon, title, choices, classes, paths, onPick }: { id: PropertyId; icon: IconName; title: string; choices: Choice[]; classes: string[]; paths: Path[]; onPick?: (value: string) => void }) {
	const current = readProperty(classes, id) ?? "";
	const list = current && !choices.some((choice) => choice.value === current) ? [...choices, { value: current, label: current }] : choices;
	return (
		<label className="num" title={`${title}: ${current || choices[0].label}`}>
			<span className="num-label">
				<Icon name={icon} size={12} />
			</span>
			<select className="input select" aria-label={title} value={current} onChange={(event) => (onPick ? onPick(event.target.value) : setProperty(paths, id, event.target.value || null))}>
				{list.map((choice) => (
					<option key={choice.value} value={choice.value}>
						{choice.label}
					</option>
				))}
			</select>
		</label>
	);
}

export const capitalized = (word: string) => word[0].toUpperCase() + word.slice(1);

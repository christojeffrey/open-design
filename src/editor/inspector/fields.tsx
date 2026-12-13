import { type MouseEvent, type SyntheticEvent, useState } from "react";
import { readColor, readProperty, spacingClass, spacingPx } from "../../core/classes";
import { COLOR_KEYWORDS, tokenColor, useColorTokens } from "../palette";
import { Icon, NumberInput, Popover, Row, Swatch } from "../ui";
import { setProperty } from "./class-edits";
import type { ChoiceFieldProps, ColorFieldProps, ColorOptionProps, ColorPickerProps, SpacingFieldProps } from "./fields.types";

const HEX_COLOR_PATTERN = /^#[0-9a-f]{3,8}$/i;

export function ColorField({ layers, prefix, id }: ColorFieldProps) {
	const { classes, paths } = layers;
	const colorTokens = useColorTokens();
	const [anchor, setAnchor] = useState<DOMRect | null>(null);
	const colorClass = readProperty(classes, id);
	const color = readColor(colorClass);
	const swatch = tokenColor(colorTokens, color?.token);
	const unsetName = id === "textColor" ? "Inherit" : "None";
	const colorName = color ? color.token : unsetName;
	const buttonTitle = colorClass ?? "Pick a color";
	const opacity = color ? (color.alpha ?? 100) : null;
	const openPicker = (event: MouseEvent<HTMLButtonElement>) => {
		const buttonRect = event.currentTarget.getBoundingClientRect();
		setAnchor(buttonRect);
	};
	const closePicker = () => setAnchor(null);
	const setOpacity = (alpha: number) => {
		if (!color) return;
		const alphaUpTo100 = Math.min(100, alpha);
		const alphaSuffix = alpha >= 100 ? "" : `/${alphaUpTo100}`;
		setProperty(paths, id, `${prefix}-${color.token}${alphaSuffix}`);
	};
	const selectColor = (token: string) => {
		const alphaSuffix = color?.alpha ? `/${color.alpha}` : "";
		setProperty(paths, id, `${prefix}-${token}${alphaSuffix}`);
		setAnchor(null);
	};
	return (
		<Row className="color-row">
			<button type="button" className="color-btn" onClick={openPicker} title={buttonTitle}>
				<Swatch color={swatch} />
				<span className="color-name">{colorName}</span>
			</button>
			<NumberInput label={<Icon name="Blend" size={12} />} title="Opacity of the color, in %" value={opacity} min={0} suffix="%" onCommit={setOpacity} />
			{anchor && <ColorPicker anchor={anchor} selectedToken={color?.token} onClose={closePicker} onSelect={selectColor} />}
		</Row>
	);
}

/** A pixel field for a spacing class: 16 writes `gap-4`, 13 writes `gap-[13px]`, 0 removes the class. */
export function SpacingField({ id, prefix, icon, layers }: SpacingFieldProps) {
	const { classes, paths } = layers;
	const spacing = readProperty(classes, id);
	const title = spacing ?? `${prefix}-0`;
	const value = spacingPx(spacing) ?? 0;
	const setSpacing = (px: number) => {
		const className = px === 0 ? null : spacingClass(prefix, px);
		setProperty(paths, id, className);
	};
	return <NumberInput label={<Icon name={icon} size={12} />} title={title} value={value} min={0} onCommit={setSpacing} />;
}

export function ChoiceField({ id, icon, title, options, layers, onSelect }: ChoiceFieldProps) {
	const { classes, paths } = layers;
	const value = readProperty(classes, id) ?? "";
	const isUnlisted = !!value && !options.some((option) => option.value === value);
	const shownOptions = isUnlisted ? [...options, { value, label: value }] : options;
	const tooltip = `${title}: ${value || options[0].label}`;
	const select = (nextValue: string) => {
		if (onSelect) onSelect(nextValue);
		else setProperty(paths, id, nextValue || null);
	};
	return (
		<label className="num" title={tooltip}>
			<span className="num-label">
				<Icon name={icon} size={12} />
			</span>
			<select className="input select" aria-label={title} value={value} onChange={(event) => select(event.target.value)}>
				{shownOptions.map((option) => (
					<option key={option.value} value={option.value}>
						{option.label}
					</option>
				))}
			</select>
		</label>
	);
}

function ColorPicker({ anchor, selectedToken, onSelect, onClose }: ColorPickerProps) {
	const colorTokens = useColorTokens();
	const [query, setQuery] = useState("");
	const [hex, setHex] = useState("#");
	const lowerCaseQuery = query.toLowerCase();
	const matchingTokens = colorTokens.filter((colorToken) => colorToken.name.includes(lowerCaseQuery));
	const hasNoTokens = colorTokens.length === 0;
	const submitHex = (event: SyntheticEvent) => {
		event.preventDefault();
		if (HEX_COLOR_PATTERN.test(hex)) onSelect(`[${hex}]`);
	};
	return (
		<Popover anchor={anchor} onClose={onClose} width={248}>
			<input className="input" autoFocus placeholder="Search colors…" aria-label="Search colors" value={query} onChange={(event) => setQuery(event.target.value)} />
			<div className="color-list">
				{COLOR_KEYWORDS.map((keyword) => (
					<ColorOption key={keyword} token={keyword} color={keyword} isSelected={selectedToken === keyword} onSelect={onSelect} />
				))}
				{matchingTokens.map((colorToken) => (
					<ColorOption key={colorToken.name} token={colorToken.name} color={colorToken.value} title={colorToken.value} isSelected={selectedToken === colorToken.name} onSelect={onSelect} />
				))}
				{hasNoTokens && <div className="muted pad">The project CSS has no color tokens.</div>}
			</div>
			<form className="row" onSubmit={submitHex}>
				<input className="input mono" aria-label="Custom hex color" value={hex} onChange={(event) => setHex(event.target.value)} />
				<button type="submit" className="btn">
					Use
				</button>
			</form>
		</Popover>
	);
}

function ColorOption({ token, color, title, isSelected, onSelect }: ColorOptionProps) {
	const className = `color-option${isSelected ? " on" : ""}`;
	return (
		<button type="button" className={className} onClick={() => onSelect(token)} title={title}>
			<Swatch color={color} />
			{token}
		</button>
	);
}

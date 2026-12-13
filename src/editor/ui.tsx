import { ICONS } from "../core/icons";
import { createElement, useEffect, useRef, useState } from "react";
import type { CheckboxProps, IconButtonProps, IconGridProps, IconProps, LabeledFieldProps, NumberInputProps, PanelSectionProps, PopoverProps, RowProps, SegmentedControlProps, SelectProps, SwatchProps, TextInputProps } from "./ui.types";

/** The element that an event came from, when it is an element of this document. */
export function eventElement(target: EventTarget | null): Element | null {
	return target instanceof Element ? target : null;
}

export function Icon({ name, size = 14, className }: IconProps) {
	const iconNode = ICONS.get(name) ?? [];
	const iconClassName = `ui-icon${className ? ` ${className}` : ""}`;
	return (
		<svg
			className={iconClassName}
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth={1.75}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			{iconNode.map(([tag, attributes], index) => createElement(tag, { key: index, ...attributes }))}
		</svg>
	);
}

export function IconButton({ icon, title, onClick, active, disabled }: IconButtonProps) {
	const className = `icon-btn${active ? " active" : ""}`;
	return (
		<button type="button" className={className} title={title} aria-label={title} aria-pressed={active} disabled={disabled} onClick={onClick}>
			<Icon name={icon} />
		</button>
	);
}

/** A text input that saves on Enter or blur, cancels on Escape, and follows outside changes. */
export function TextInput({ value, onCommit, placeholder, mono, label }: TextInputProps) {
	const [draft, setDraft] = useState(value);
	useEffect(() => setDraft(value), [value]);
	const commit = () => {
		if (draft !== value) onCommit(draft);
	};
	const className = `input${mono ? " mono" : ""}`;
	return (
		<input
			className={className}
			value={draft}
			placeholder={placeholder}
			aria-label={label ?? placeholder}
			spellCheck={false}
			onChange={(event) => setDraft(event.target.value)}
			onBlur={commit}
			onKeyDown={(event) => {
				if (event.key === "Enter") {
					commit();
					event.currentTarget.blur();
				}
				if (event.key === "Escape") {
					setDraft(value);
					event.currentTarget.blur();
				}
			}}
		/>
	);
}

/** A number field. Drag its label to change the value, like Figma. Arrow keys step by 1, or 10 with Shift. */
export function NumberInput({ label, value, onCommit, min, placeholder, title, suffix }: NumberInputProps) {
	const roundedValue = value === null ? null : Math.round(value * 100) / 100;
	const text = roundedValue === null ? "" : String(roundedValue);
	const [draft, setDraft] = useState(text);
	const [scrubbedValue, setScrubbedValue] = useState<number | null>(null);
	const scrubStart = useRef<{ pointerX: number; value: number } | null>(null);
	useEffect(() => setDraft(text), [text]);
	const clamp = (number: number) => (min === undefined ? number : Math.max(min, number));
	const commit = (typedText: string) => {
		const typedNumber = Number(typedText);
		if (typedText.trim() !== "" && Number.isFinite(typedNumber) && typedNumber !== value) {
			const committedValue = clamp(typedNumber);
			onCommit(committedValue);
		} else setDraft(text);
	};
	const inputText = scrubbedValue !== null ? String(scrubbedValue) : draft;
	return (
		<label className="num" title={title}>
			<span
				className="num-label"
				onPointerDown={(event) => {
					event.preventDefault();
					event.currentTarget.setPointerCapture(event.pointerId);
					scrubStart.current = { pointerX: event.clientX, value: value ?? 0 };
				}}
				onPointerMove={(event) => {
					if (!scrubStart.current) return;
					const step = event.shiftKey ? 10 : 1;
					const draggedValue = Math.round(scrubStart.current.value + ((event.clientX - scrubStart.current.pointerX) / 2) * step);
					const clampedValue = clamp(draggedValue);
					setScrubbedValue(clampedValue);
				}}
				onPointerUp={() => {
					if (scrubbedValue !== null && scrubbedValue !== value) onCommit(scrubbedValue);
					scrubStart.current = null;
					setScrubbedValue(null);
				}}
			>
				{label}
			</span>
			<input
				className="input"
				value={inputText}
				placeholder={placeholder}
				inputMode="decimal"
				onChange={(event) => setDraft(event.target.value)}
				onBlur={(event) => commit(event.target.value)}
				onKeyDown={(event) => {
					if (event.key === "Enter") event.currentTarget.blur();
					if (event.key === "Escape") {
						setDraft(text);
						event.currentTarget.blur();
					}
					if (event.key === "ArrowUp" || event.key === "ArrowDown") {
						event.preventDefault();
						const nextValue = (value ?? 0) + (event.key === "ArrowUp" ? 1 : -1) * (event.shiftKey ? 10 : 1);
						const clampedValue = clamp(nextValue);
						onCommit(clampedValue);
					}
				}}
			/>
			{suffix && <span className="num-suffix">{suffix}</span>}
		</label>
	);
}

export function Select({ value, options, onChange, label }: SelectProps) {
	return (
		<select className="input select" aria-label={label} title={label} value={value} onChange={(event) => onChange(event.target.value)}>
			{options.map((selectOption) => (
				<option key={selectOption.value} value={selectOption.value}>
					{selectOption.label}
				</option>
			))}
		</select>
	);
}

export function SegmentedControl<TValue extends string>({ value, options, onChange, label }: SegmentedControlProps<TValue>) {
	return (
		<div className="segmented" role="group" aria-label={label}>
			{options.map((option) => (
				<button
					key={option.value}
					type="button"
					className={option.value === value ? "on" : ""}
					title={option.title}
					aria-label={option.title}
					aria-pressed={option.value === value}
					onClick={() => onChange(option.value)}
				>
					<Icon name={option.icon} />
				</button>
			))}
		</div>
	);
}

/** A titled part of a side panel. The title row folds it, and holds its actions on the right. */
export function PanelSection({ title, id, actions, children, defaultOpen = true, isUnset }: PanelSectionProps) {
	const storageKey = `open-design-open-${id}`;
	const [open, setOpen] = useState(() => (localStorage.getItem(storageKey) ?? String(defaultOpen)) === "true");
	const toggle = () => {
		setOpen(!open);
		const storedText = String(!open);
		localStorage.setItem(storageKey, storedText);
	};
	const className = `psec${isUnset ? " empty" : ""}`;
	const showsBody = open && !isUnset && children;
	return (
		<section className={className}>
			<div className="psec-head">
				<button type="button" className="psec-title" onClick={toggle} aria-expanded={open}>
					{!isUnset && <Icon name={open ? "ChevronDown" : "ChevronRight"} size={12} />}
					{title}
				</button>
				<div className="psec-actions">{actions}</div>
			</div>
			{showsBody && <div className="psec-body">{children}</div>}
		</section>
	);
}

export function Row({ children, className }: RowProps) {
	const rowClassName = `row${className ? ` ${className}` : ""}`;
	return <div className={rowClassName}>{children}</div>;
}

export function LabeledField({ label, children }: LabeledFieldProps) {
	return (
		<label className="labeled">
			<span>{label}</span>
			{children}
		</label>
	);
}

export function Checkbox({ checked, onChange, isDark, children }: CheckboxProps) {
	const className = `check${isDark ? " dark" : ""}`;
	return (
		<label className={className}>
			<input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
			{children}
		</label>
	);
}

export function IconGrid({ iconNames, tileProps }: IconGridProps) {
	return (
		<div className="icon-grid">
			{iconNames.map((iconName) => (
				<button key={iconName} type="button" {...tileProps(iconName)}>
					<Icon name={iconName} size={16} />
				</button>
			))}
		</div>
	);
}

export function Swatch({ color, size = 14 }: SwatchProps) {
	const className = `swatch${color ? "" : " none"}`;
	return <span className={className} style={{ width: size, height: size, background: color ?? undefined }} />;
}

/** A popover that closes on an outside click or Escape. */
export function Popover({ anchor, onClose, children, width }: PopoverProps) {
	const ref = useRef<HTMLDivElement>(null);
	const closeRef = useRef(onClose);
	closeRef.current = onClose;
	useEffect(() => {
		const closeOnOutsidePress = (event: PointerEvent) => {
			if (ref.current && !(event.target instanceof Node && ref.current.contains(event.target))) closeRef.current();
		};
		const closeOnEscape = (event: KeyboardEvent) => event.key === "Escape" && closeRef.current();
		window.addEventListener("pointerdown", closeOnOutsidePress, { capture: true });
		window.addEventListener("keydown", closeOnEscape);
		return () => {
			window.removeEventListener("pointerdown", closeOnOutsidePress, { capture: true });
			window.removeEventListener("keydown", closeOnEscape);
		};
	}, []);
	const rightmostLeft = window.innerWidth - width - 8;
	const clampedLeft = Math.min(anchor.left, rightmostLeft);
	const left = Math.max(8, clampedLeft);
	const top = Math.min(anchor.bottom + 4, window.innerHeight - 320);
	return (
		<div ref={ref} className="popover" style={{ left, top, width }}>
			{children}
		</div>
	);
}

export function plural(count: number, word: string): string {
	return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export function capitalized(word: string): string {
	return word[0].toUpperCase() + word.slice(1);
}

export function isTyping(): boolean {
	const element = document.activeElement;
	return !!element && (element.tagName === "INPUT" || element.tagName === "TEXTAREA" || element.tagName === "SELECT" || (element instanceof HTMLElement && element.isContentEditable));
}

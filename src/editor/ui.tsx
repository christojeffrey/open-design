/** Small controls shared by the panels: icons, fields that commit on Enter, number fields with label scrubbing. */
import { ICONS } from "../core/icons";
import { type ReactNode, createElement, useEffect, useRef, useState } from "react";

/** A lucide icon name in PascalCase, such as `ChevronDown`. */
export type IconName = string;

/** The element that an event came from, when it is an element of this document. */
export function eventElement(target: EventTarget | null): Element | null {
	return target instanceof Element ? target : null;
}

export function Icon({ name, size = 14, className }: { name: IconName; size?: number; className?: string }) {
	const data = ICONS.get(name) ?? [];
	return (
		<svg
			className={`ui-icon${className ? ` ${className}` : ""}`}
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
			{data.map(([tag, attributes], index) => createElement(tag, { key: index, ...attributes }))}
		</svg>
	);
}

export function IconButton({
	icon,
	title,
	onClick,
	active,
	disabled,
	className,
	children,
}: {
	icon?: IconName;
	title: string;
	onClick?: (event: React.MouseEvent) => void;
	active?: boolean;
	disabled?: boolean;
	className?: string;
	children?: ReactNode;
}) {
	return (
		<button
			type="button"
			className={`icon-btn${active ? " active" : ""}${className ? ` ${className}` : ""}`}
			title={title}
			aria-label={title}
			aria-pressed={active}
			disabled={disabled}
			onClick={onClick}
		>
			{icon && <Icon name={icon} />}
			{children}
		</button>
	);
}

/** A text input that saves on Enter or blur, cancels on Escape, and follows outside changes. */
export function TextInput({
	value,
	onCommit,
	placeholder,
	mono,
	className,
	label,
	autoFocus,
}: {
	value: string;
	onCommit: (value: string) => void;
	placeholder?: string;
	mono?: boolean;
	className?: string;
	label?: string;
	autoFocus?: boolean;
}) {
	const [draft, setDraft] = useState(value);
	useEffect(() => setDraft(value), [value]);
	const commit = () => {
		if (draft !== value) onCommit(draft);
	};
	return (
		<input
			className={`input${mono ? " mono" : ""}${className ? ` ${className}` : ""}`}
			value={draft}
			placeholder={placeholder}
			aria-label={label ?? placeholder}
			autoFocus={autoFocus}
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
export function NumberInput({
	label,
	value,
	onCommit,
	min,
	placeholder,
	title,
	suffix,
}: {
	label: ReactNode;
	value: number | null;
	onCommit: (value: number) => void;
	min?: number;
	placeholder?: string;
	title?: string;
	suffix?: string;
}) {
	const text = value === null ? "" : String(Math.round(value * 100) / 100);
	const [draft, setDraft] = useState(text);
	const [scrub, setScrub] = useState<number | null>(null);
	const start = useRef<{ x: number; value: number } | null>(null);
	useEffect(() => setDraft(text), [text]);
	const clamp = (value: number) => (min === undefined ? value : Math.max(min, value));
	const commit = (raw: string) => {
		const parsed = Number(raw);
		if (raw.trim() !== "" && Number.isFinite(parsed) && parsed !== value) onCommit(clamp(parsed));
		else setDraft(text);
	};
	return (
		<label className="num" title={title}>
			<span
				className="num-label"
				onPointerDown={(event) => {
					event.preventDefault();
					event.currentTarget.setPointerCapture(event.pointerId);
					start.current = { x: event.clientX, value: value ?? 0 };
				}}
				onPointerMove={(event) => {
					if (!start.current) return;
					const step = event.shiftKey ? 10 : 1;
					setScrub(clamp(Math.round(start.current.value + ((event.clientX - start.current.x) / 2) * step)));
				}}
				onPointerUp={() => {
					if (scrub !== null && scrub !== value) onCommit(scrub);
					start.current = null;
					setScrub(null);
				}}
			>
				{label}
			</span>
			<input
				className="input"
				value={scrub !== null ? String(scrub) : draft}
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
						const next = clamp((value ?? 0) + (event.key === "ArrowUp" ? 1 : -1) * (event.shiftKey ? 10 : 1));
						onCommit(next);
					}
				}}
			/>
			{suffix && <span className="num-suffix">{suffix}</span>}
		</label>
	);
}

export function Select({
	value,
	options,
	onChange,
	label,
	className,
}: {
	value: string;
	options: { value: string; label: string }[];
	onChange: (value: string) => void;
	label: string;
	className?: string;
}) {
	return (
		<select className={`input select${className ? ` ${className}` : ""}`} aria-label={label} title={label} value={value} onChange={(event) => onChange(event.target.value)}>
			{options.map((selectOption) => (
				<option key={selectOption.value} value={selectOption.value}>
					{selectOption.label}
				</option>
			))}
		</select>
	);
}

export function Segmented<T extends string>({
	value,
	options,
	onChange,
	label,
}: {
	value: T | null;
	options: { value: T; icon?: IconName; text?: string; title: string }[];
	onChange: (value: T) => void;
	label: string;
}) {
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
					{option.icon ? <Icon name={option.icon} /> : option.text}
				</button>
			))}
		</div>
	);
}

/** A titled part of a side panel. The title row folds it, and holds its actions on the right. */
export function PanelSection({
	title,
	actions,
	children,
	defaultOpen = true,
	empty,
	id,
}: {
	title: ReactNode;
	actions?: ReactNode;
	children?: ReactNode;
	defaultOpen?: boolean;
	/** A section with no value: only the title and its add action show. */
	empty?: boolean;
	id?: string;
}) {
	const key = id ? `open-design-open-${id}` : null;
	const [open, setOpen] = useState(() => (key ? (localStorage.getItem(key) ?? String(defaultOpen)) === "true" : defaultOpen));
	const toggle = () => {
		setOpen(!open);
		if (key) localStorage.setItem(key, String(!open));
	};
	return (
		<section className={`psec${empty ? " empty" : ""}`}>
			<div className="psec-head">
				<button type="button" className="psec-title" onClick={toggle} aria-expanded={open}>
					{!empty && <Icon name={open ? "ChevronDown" : "ChevronRight"} size={12} />}
					{title}
				</button>
				<div className="psec-actions">{actions}</div>
			</div>
			{open && !empty && children && <div className="psec-body">{children}</div>}
		</section>
	);
}

export function Swatch({ color, size = 14 }: { color: string | null; size?: number }) {
	return <span className={`swatch${color ? "" : " none"}`} style={{ width: size, height: size, background: color ?? undefined }} />;
}

/** A popover that closes on an outside click or Escape. */
export function Popover({ anchor, onClose, children, width = 240 }: { anchor: DOMRect; onClose: () => void; children: ReactNode; width?: number }) {
	const ref = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const down = (event: PointerEvent) => {
			if (ref.current && !(event.target instanceof Node && ref.current.contains(event.target))) onClose();
		};
		const key = (event: KeyboardEvent) => event.key === "Escape" && onClose();
		window.addEventListener("pointerdown", down, true);
		window.addEventListener("keydown", key);
		return () => {
			window.removeEventListener("pointerdown", down, true);
			window.removeEventListener("keydown", key);
		};
	}, [onClose]);
	const left = Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8));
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

export function isTyping(): boolean {
	const element = document.activeElement;
	return !!element && (element.tagName === "INPUT" || element.tagName === "TEXTAREA" || element.tagName === "SELECT" || (element instanceof HTMLElement && element.isContentEditable));
}

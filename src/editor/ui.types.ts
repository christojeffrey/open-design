import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from "react";
import type { IconName } from "../core/icons";

export type IconProps = { name: IconName; size?: number; className?: string };

export type IconButtonProps = {
	icon: IconName;
	title: string;
	onClick: (event: MouseEvent) => void;
	active?: boolean;
	disabled?: boolean;
};

export type TextInputProps = {
	value: string;
	onCommit: (value: string) => void;
	placeholder?: string;
	mono?: boolean;
	label?: string;
};

export type NumberInputProps = {
	label: ReactNode;
	value: number | null;
	onCommit: (value: number) => void;
	min?: number;
	placeholder?: string;
	title?: string;
	suffix?: string;
};

export type SelectOption = { value: string; label: string };

export type SelectProps = {
	value: string;
	options: SelectOption[];
	onChange: (value: string) => void;
	label: string;
};

export type SegmentedControlProps<TValue extends string> = {
	value: TValue | null;
	options: { value: TValue; icon: IconName; title: string }[];
	onChange: (value: TValue) => void;
	label: string;
};

export type PanelSectionProps = {
	title: ReactNode;
	id: string;
	actions?: ReactNode;
	children?: ReactNode;
	defaultOpen?: boolean;
	/** The section has no value yet, so only the title and its add action show. */
	isUnset?: boolean;
};

export type RowProps = { children: ReactNode; className?: string };

export type LabeledFieldProps = { label: string; children: ReactNode };

export type CheckboxProps = { checked: boolean; onChange: (checked: boolean) => void; isDark?: boolean; children: ReactNode };

export type IconGridProps = { iconNames: IconName[]; tileProps: (iconName: IconName) => ButtonHTMLAttributes<HTMLButtonElement> };

export type SwatchProps = { color: string | null; size?: number };

export type PopoverProps = { anchor: DOMRect; onClose: () => void; children: ReactNode; width: number };

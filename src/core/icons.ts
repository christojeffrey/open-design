import { type IconNode, icons } from "lucide";

export type IconName = keyof typeof icons;

const ICON_ENTRIES = Object.entries(icons);

/** The lucide icons by PascalCase name, such as `ChevronDown`. */
export const ICONS: ReadonlyMap<string, IconNode> = new Map(ICON_ENTRIES);

export const ICON_NAMES: readonly IconName[] = Object.keys(icons).filter(isIconName);

/** `ChevronDown` → `chevron-down`, `Grid3x3` → `grid-3x3`: the name that `<Icon name>` takes. */
export function iconKebabName(pascalName: string): string {
	return pascalName
		.replace(/([a-z0-9])([A-Z])/g, "$1-$2")
		.replace(/([a-zA-Z])(\d)/g, "$1-$2")
		.toLowerCase();
}

export function iconByKebabName(kebabName: string): IconNode | undefined {
	const pascalName = kebabName.replace(/(^|-)(\w)/g, (_, __, letter: string) => letter.toUpperCase());
	return ICONS.get(pascalName);
}

function isIconName(name: string): name is IconName {
	return name in icons;
}

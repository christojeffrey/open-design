import { type IconNode, icons } from "lucide";

/** The lucide icons by PascalCase name, such as `ChevronDown`. */
export const ICONS: ReadonlyMap<string, IconNode> = new Map(Object.entries(icons));

/** `ChevronDown` → `chevron-down`, `Grid3x3` → `grid-3x3`: the name that `<Icon name>` takes. */
export function iconFileName(pascalName: string): string {
	return pascalName
		.replace(/([a-z0-9])([A-Z])/g, "$1-$2")
		.replace(/([a-zA-Z])(\d)/g, "$1-$2")
		.toLowerCase();
}

export function iconByFileName(fileName: string): IconNode | undefined {
	const pascalName = fileName.replace(/(^|-)(\w)/g, (_, __, letter: string) => letter.toUpperCase());
	return ICONS.get(pascalName);
}

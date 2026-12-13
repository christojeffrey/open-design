import { ICON_NAMES, type IconName } from "../core/icons";

/** Spaces and dashes in the query are ignored, so `chevron down` finds `ChevronDown`. */
export function iconNamesMatching(query: string): IconName[] {
	const searchText = query.toLowerCase().replace(/[\s-]/g, "");
	return ICON_NAMES.filter((iconName) => {
		const lowerCaseName = iconName.toLowerCase();
		return lowerCaseName.includes(searchText);
	});
}

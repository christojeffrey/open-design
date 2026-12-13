export type TailwindGroup = { name: string; attributes: Record<string, string | null> };

const DISPLAY_UTILITIES = new Set([
	"block", "inline-block", "inline", "flex", "inline-flex", "grid", "inline-grid", "contents", "hidden", "flow-root", "list-item",
	"table", "inline-table", "table-caption", "table-cell", "table-column", "table-column-group", "table-footer-group", "table-header-group", "table-row-group", "table-row",
]);
const GROUP_DATA = /^group-data-\[([\w-]+)(?:=([^\]]*))?\](?:\/([\w-]+))?$/;
const COLON_OUTSIDE_BRACKETS = /:(?![^[\]]*\])/;

export function collectGroups(classes: string, attributes: Record<string, string | null>): TailwindGroup[] {
	return classes
		.split(/\s+/)
		.filter((name) => name === "group" || name.startsWith("group/"))
		.map((name) => ({ name: name.slice("group/".length), attributes }));
}

export function isNeverShown(classes: string, groups: TailwindGroup[]): boolean {
	let hiddenByDefault = false;
	let hiddenByState = false;
	let shownByDefault = false;
	for (const className of classes.split(/\s+/)) {
		const variants = className.split(COLON_OUTSIDE_BRACKETS);
		const utility = variants.pop() ?? "";
		const utilityName = utility.replace(/^!|!$/g, "");
		if (!DISPLAY_UTILITIES.has(utilityName) && !utilityName.startsWith("[display:")) continue;
		if (utilityName !== utility) return false;
		if (variants.length === 0) {
			if (utility === "hidden") hiddenByDefault = true;
			else shownByDefault = true;
			continue;
		}
		const states = variants.map((variant) => groupDataApplies(variant, groups));
		if (utility === "hidden") hiddenByState ||= states.every((state) => state === true);
		else if (!states.includes(false)) return false;
	}
	return hiddenByState || (hiddenByDefault && !shownByDefault);
}

function groupDataApplies(variant: string, groups: TailwindGroup[]): boolean | null {
	const match = GROUP_DATA.exec(variant);
	if (!match) return null;
	const [, key, value, name] = match;
	const expected = value?.replace(/^(["'])(.*)\1$/, "$2").replaceAll("_", " ");
	return groups.some((group) => {
		const actual = group.name === (name ?? "") ? group.attributes[`data-${key}`] : undefined;
		return typeof actual === "string" && (expected === undefined || actual === expected);
	});
}

import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { CopyRule } from "../core/copies";
import { expandHome, stringField } from "./utils";

export type DesignConfig = { css: string | null; copies: CopyRule[] };

export function readDesignConfig(folderPath: string): DesignConfig {
	const path = join(folderPath, "design.config.json");
	if (!existsSync(path)) return { css: null, copies: [] };
	const configText = readFileSync(path, "utf8");
	const parsedConfig: unknown = JSON.parse(configText);
	const copies = copyRulesOrThrow(parsedConfig);
	const cssSetting = stringField(parsedConfig, "css");
	if (!cssSetting) return { css: null, copies };
	const cssPath = expandHome(cssSetting);
	return { css: resolve(folderPath, cssPath), copies };
}

/** Throws on a rule with a wrong shape, because a rule that is skipped reports nothing. */
function copyRulesOrThrow(parsedConfig: unknown): CopyRule[] {
	const copies: unknown = typeof parsedConfig === "object" && parsedConfig !== null && "copies" in parsedConfig ? parsedConfig.copies : [];
	if (!Array.isArray(copies)) throw new Error('design.config.json: "copies" must be a list');
	return copies.map((copyRule: unknown) => {
		const component = stringField(copyRule, "component");
		const element = stringField(copyRule, "element");
		if (!component || !element) throw new Error('design.config.json: each "copies" rule needs "component" and "element"');
		const children = selectorsOrThrow(copyRule, "children");
		const has = selectorsOrThrow(copyRule, "has");
		return { component, element, children, has };
	});
}

function selectorsOrThrow(copyRule: unknown, key: "children" | "has"): string[] | undefined {
	const selectors: unknown = typeof copyRule === "object" && copyRule !== null ? Reflect.get(copyRule, key) : undefined;
	if (selectors === undefined || isStringList(selectors)) return selectors;
	throw new Error(`design.config.json: "${key}" of a "copies" rule must be a list of selectors`);
}

function isStringList(value: unknown): value is string[] {
	return Array.isArray(value) && value.every((item) => typeof item === "string");
}

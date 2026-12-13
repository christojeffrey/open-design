import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { expandHome, stringField } from "./utils";

export type DesignConfig = { css: string | null };

export function readDesignConfig(folderPath: string): DesignConfig {
	const path = join(folderPath, "design.config.json");
	if (!existsSync(path)) return { css: null };
	const configText = readFileSync(path, "utf8");
	const parsedConfig: unknown = JSON.parse(configText);
	const cssSetting = stringField(parsedConfig, "css");
	if (!cssSetting) return { css: null };
	const cssPath = expandHome(cssSetting);
	return { css: resolve(folderPath, cssPath) };
}

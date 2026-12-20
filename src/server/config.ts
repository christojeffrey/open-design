import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { expandHome, stringField } from "./utils";

export const DESIGN_FILE_SUFFIX = ".opd";

export type DesignConfig = { css: string | null };

export function readDesignConfig(folderPath: string): DesignConfig {
	const designFiles = readdirSync(folderPath).filter((file) => file.endsWith(DESIGN_FILE_SUFFIX));
	if (designFiles.length > 1) throw new Error(`${folderPath} has more than one ${DESIGN_FILE_SUFFIX} file: ${designFiles.join(", ")}`);
	const [designFile] = designFiles;
	if (!designFile) return { css: null };
	const configText = readFileSync(join(folderPath, designFile), "utf8");
	const parsedConfig: unknown = JSON.parse(configText);
	const cssSetting = stringField(parsedConfig, "css");
	if (!cssSetting) return { css: null };
	const cssPath = expandHome(cssSetting);
	return { css: resolve(folderPath, cssPath) };
}

import { useAtomValue } from "jotai";
import { useEffect, useState } from "react";
import type { ColorToken } from "../core/tokens";
import { cssVersionAtom } from "./project.atoms";
import { toastFailure } from "./ui.atoms";

let cache: { version: number; tokens: ColorToken[] } | null = null;

export function useColorTokens(): ColorToken[] {
	const cssVersion = useAtomValue(cssVersionAtom);
	const [colorTokens, setColorTokens] = useState(cache?.tokens ?? []);
	useEffect(() => {
		if (cache?.version === cssVersion) return setColorTokens(cache.tokens);
		let alive = true;
		fetch("/api/colors")
			.then((response) => response.json())
			.then((tokens: ColorToken[]) => {
				cache = { version: cssVersion, tokens };
				if (alive) setColorTokens(tokens);
			})
			.catch(toastFailure);
		return () => {
			alive = false;
		};
	}, [cssVersion]);
	return colorTokens;
}

export const COLOR_KEYWORDS = ["white", "black", "transparent"];

export function tokenColor(colorTokens: ColorToken[], tokenName: string | undefined): string | null {
	if (!tokenName) return null;
	if (tokenName.startsWith("[")) return tokenName.slice(1, -1);
	if (COLOR_KEYWORDS.includes(tokenName)) return tokenName;
	return colorTokens.find((colorToken) => colorToken.name === tokenName)?.value ?? null;
}

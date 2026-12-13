/** The color tokens of the project, with their values, for the fill, stroke and text pickers. */
import { useAtomValue } from "jotai";
import { useEffect, useState } from "react";
import { cssVersionAtom } from "./project.atoms";
import { toastFailure } from "./ui.atoms";

export type ColorToken = { name: string; value: string };

let cache: { version: number; tokens: ColorToken[] } | null = null;

export function usePalette(): ColorToken[] {
	const version = useAtomValue(cssVersionAtom);
	const [tokens, setTokens] = useState(cache?.tokens ?? []);
	useEffect(() => {
		if (cache?.version === version) return setTokens(cache.tokens);
		let alive = true;
		fetch("/api/colors")
			.then((response) => response.json())
			.then((list: ColorToken[]) => {
				cache = { version, tokens: list };
				if (alive) setTokens(list);
			})
			.catch(toastFailure);
		return () => {
			alive = false;
		};
	}, [version]);
	return tokens;
}

export function tokenColor(tokens: ColorToken[], token: string | undefined): string | null {
	if (!token) return null;
	if (token.startsWith("[")) return token.slice(1, -1);
	if (token === "white" || token === "black" || token === "transparent") return token;
	return tokens.find((paletteToken) => paletteToken.name === token)?.value ?? null;
}

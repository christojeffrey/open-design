export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export function firstFreeSuffix(firstSuffix: number, isTaken: (suffix: number) => boolean): number {
	let suffix = firstSuffix;
	while (isTaken(suffix)) suffix++;
	return suffix;
}

import { homedir } from "node:os";

export function expandHome(path: string): string {
	const home = homedir();
	return path.replace(/^~(?=\/)/, home);
}

export function stringField(value: unknown, key: string): string | undefined {
	if (typeof value !== "object" || value === null || !(key in value)) return undefined;
	const field: unknown = Reflect.get(value, key);
	return typeof field === "string" ? field : undefined;
}

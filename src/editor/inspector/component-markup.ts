type PropInput = { propName: string; values: string[] };

/** Reads `size = sm md lg`: the prop name, then its values. Null when the name is not valid. */
export function parsePropInput(input: string): PropInput | null {
	const [propName, ...values] = input.trim().split(/\s*[=:]\s*|\s+/).filter(Boolean);
	if (!propName || !/^[a-z][\w-]*$/.test(propName)) return null;
	return { propName, values };
}

export function propMarkup({ propName, values }: PropInput): string {
	return values.length ? `<Prop name="${propName}" values="${values.join(" ")}" default="${values[0]}" />` : `<Prop name="${propName}" default="${propName}" />`;
}

export function variantMarkup(propName: string, value: string): string {
	return `<Variant ${propName}="${value}" class="" />`;
}

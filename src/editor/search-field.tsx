import type { SearchFieldProps } from "./search-field.types";
import { Icon, IconButton } from "./ui";

export function SearchField({ label, placeholder, query, onChange }: SearchFieldProps) {
	return (
		<div className="search">
			<Icon name="Search" size={12} />
			<input aria-label={label} placeholder={placeholder} value={query} onChange={(event) => onChange(event.target.value)} />
			{query && <IconButton icon="X" title="Clear the search" onClick={() => onChange("")} />}
		</div>
	);
}

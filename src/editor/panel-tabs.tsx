import type { PanelTabsProps } from "./panel-tabs.types";

export function PanelTabs<TTab extends string>({ tabs, activeTab, onSelect, endButton }: PanelTabsProps<TTab>) {
	return (
		<div className="panel-tabs">
			{tabs.map(({ tab, label }) => (
				<button key={tab} type="button" className={`panel-tab${activeTab === tab ? " active" : ""}`} onClick={() => onSelect(tab)}>
					{label}
				</button>
			))}
			<span className="spacer" />
			{endButton}
		</div>
	);
}

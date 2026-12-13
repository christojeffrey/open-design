import type { ReactNode } from "react";

export type PanelTabsProps<TTab extends string> = {
	tabs: { tab: TTab; label: ReactNode }[];
	activeTab: TTab;
	onSelect: (tab: TTab) => void;
	endButton: ReactNode;
};

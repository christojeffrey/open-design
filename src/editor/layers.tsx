import { useAtomValue } from "jotai";
import { AssetList } from "./asset-list";
import { CommentsPanel, useOpenCommentCount } from "./comments";
import { LayerTree } from "./layer-tree";
import { PageList } from "./page-list";
import { PanelTabs } from "./panel-tabs";
import type { PanelTabsProps } from "./panel-tabs.types";
import { type Preferences, preferencesAtom, setPreferences } from "./prefs.atoms";
import { IconButton } from "./ui";

export function LeftPanel() {
	const tab = useAtomValue(preferencesAtom).leftTab;
	const openComments = useOpenCommentCount();
	const commentsLabel = <>Comments{openComments > 0 && <span className="tab-count">{openComments}</span>}</>;
	const tabs: PanelTabsProps<Preferences["leftTab"]>["tabs"] = [
		{ tab: "file", label: "File" },
		{ tab: "assets", label: "Assets" },
		{ tab: "comments", label: commentsLabel },
	];
	const hidePanel = () => setPreferences({ showLeft: false });
	return (
		<div className="left-panel">
			<PanelTabs tabs={tabs} activeTab={tab} onSelect={(leftTab) => setPreferences({ leftTab })} endButton={<IconButton icon="PanelLeftClose" title="Hide the left panel (⌥⌘1)" onClick={hidePanel} />} />
			{tab === "file" && (
				<>
					<PageList />
					<LayerTree />
				</>
			)}
			{tab === "assets" && (
				<div className="panel-scroll">
					<AssetList />
				</div>
			)}
			{tab === "comments" && <CommentsPanel />}
		</div>
	);
}

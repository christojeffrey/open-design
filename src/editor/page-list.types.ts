import type { IconName } from "../core/icons";
import type { Page } from "../core/project";

export type PageRowProps = { page: Page; label: string; icon: IconName; frameCount: number | null; isActive: boolean };

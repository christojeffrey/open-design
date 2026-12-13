import type { IconName } from "../core/icons";
import type { ComponentDefinition } from "../core/render";

export type ElementPreset = { label: string; icon: IconName; markup: string };

export type ComponentAssetRowProps = { componentDefinition: ComponentDefinition; instanceCount: number; canInsert: boolean };

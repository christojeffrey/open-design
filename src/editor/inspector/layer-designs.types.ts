import type { ReactNode } from "react";
import type { IconName } from "../../core/icons";
import type { ElementNode, Path } from "../../core/parse";
import type { PropDefinition } from "../../core/render";

export type LayerDesignProps = { path: Path; node: ElementNode };

export type LayerHeaderProps = { icon: IconName; iconClassName: string; title: string; kind: string; node: ElementNode; children?: ReactNode };

export type InstancePropFieldProps = LayerDesignProps & { propDefinition: PropDefinition };

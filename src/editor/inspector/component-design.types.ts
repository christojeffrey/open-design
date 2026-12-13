import type { ElementNode, Path } from "../../core/parse";
import type { ComponentDefinition } from "../../core/render";

/** `path` is the component, and `children` are all its child elements. */
export type ComponentChildrenProps = { path: Path; children: ElementNode[] };

export type VariantsSectionProps = ComponentChildrenProps & { componentDefinition: ComponentDefinition | undefined };

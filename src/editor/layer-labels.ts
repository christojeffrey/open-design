import { nodeClasses } from "../core/edit";
import type { IconName } from "../core/icons";
import { type ElementNode, attributesExceptClass, elementText, elements, isComponentTag, stringAttribute } from "../core/parse";
import { LAYER_ATTRIBUTES } from "../core/render";

export function layerIcon(node: ElementNode): { icon: IconName; tone?: "comp" | "frame" } {
	if (node.tag === "Section") return { icon: "SquareDashed" };
	if (node.tag === "Frame") return { icon: "Frame", tone: "frame" };
	if (node.tag === "Component") return { icon: "Component", tone: "comp" };
	if (node.tag === "Prop") return { icon: "SlidersHorizontal", tone: "comp" };
	if (node.tag === "Variant") return { icon: "Shapes", tone: "comp" };
	if (node.tag === "Slot") return { icon: "SquareDashedBottom", tone: "comp" };
	if (node.tag === "Icon") return { icon: "Smile" };
	if (node.tag === "Collection") return { icon: "Layers" };
	if (node.tag === "Variable") return { icon: "Variable" };
	if (node.tag === "TextStyle") return { icon: "Type" };
	if (isComponentTag(node.tag)) return { icon: "Diamond", tone: "comp" };
	if (node.tag === "img") return { icon: "Image" };
	if (node.tag === "input" || node.tag === "textarea") return { icon: "TextCursorInput" };
	const classes = nodeClasses(node);
	if (classes.includes("flex") || classes.includes("inline-flex")) return { icon: classes.includes("flex-col") ? "Rows3" : "Columns3" };
	if (classes.includes("grid")) return { icon: "Grid2x2" };
	if (elements(node.children).length === 0 && elementText(node) !== undefined) return { icon: "Type" };
	return { icon: "Square" };
}

export function layerLabel(node: ElementNode): { text: string; subtitle?: string } {
	const name = stringAttribute(node, "name");
	if (node.tag === "Frame") return { text: name ?? "Frame", subtitle: stringAttribute(node, "id") };
	if (node.tag === "Section" || node.tag === "Component" || node.tag === "Collection" || node.tag === "Variable" || node.tag === "TextStyle") return { text: name ?? node.tag };
	if (node.tag === "Prop") return { text: name ?? "prop", subtitle: stringAttribute(node, "values") ?? "text" };
	if (node.tag === "Variant") {
		const conditionsText = attributesExceptClass(node)
			.map((attribute) => `${attribute.name}=${attribute.value}`)
			.join(" ");
		return { text: conditionsText || "variant" };
	}
	if (node.tag === "Icon") return { text: name ?? "icon" };
	const text = elementText(node);
	if (isComponentTag(node.tag)) {
		const propValues = node.attributes
			.filter((attribute) => !LAYER_ATTRIBUTES.includes(attribute.name))
			.map((attribute) => `${attribute.value}`)
			.join(" ");
		const subtitle = [propValues, text].filter(Boolean).join(" · ");
		return { text: name ?? node.tag, subtitle };
	}
	if (name) return { text: name, subtitle: node.tag };
	if (text && elements(node.children).length === 0) return { text };
	const firstClasses = nodeClasses(node).slice(0, 3).join(" ");
	return { text: node.tag, subtitle: firstClasses };
}

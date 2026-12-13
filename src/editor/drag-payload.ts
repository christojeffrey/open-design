export const DRAG_PAYLOAD_TYPE = "application/x-open-design";

/** What the Assets tab drags onto the canvas. */
type DragPayload = { kind: "component" | "icon"; name: string };

export function writeDragPayload(event: { dataTransfer: DataTransfer }, payload: DragPayload): void {
	const data = JSON.stringify(payload);
	event.dataTransfer.setData(DRAG_PAYLOAD_TYPE, data);
	event.dataTransfer.effectAllowed = "copy";
}

export function readDragPayload(data: string): DragPayload | null {
	const dropped: unknown = JSON.parse(data);
	if (typeof dropped !== "object" || dropped === null || !("kind" in dropped) || !("name" in dropped)) return null;
	const { kind, name } = dropped;
	if (typeof name !== "string") return null;
	if (kind !== "component" && kind !== "icon") return null;
	return { kind, name };
}

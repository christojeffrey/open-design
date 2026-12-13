import type { View } from "../project.atoms";

export type FrameWorldProps = {
	cssVersion: number;
	view: View;
	onWorldReady: (world: HTMLElement) => void;
};

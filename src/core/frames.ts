export const DEFAULT_FRAME_SIZE = { w: 1440, h: 900 };

/** A frame wider than this needs a mobile frame beside it. */
export const MOBILE_BREAKPOINT_WIDTH = 600;

export const FRAME_GAP = 80;

const COMPONENT_KEY_PREFIX = "component:";

/** Relative to `originX`, and negative infinity when there are no frames. */
export function framesRightEdge(frames: { x: number; w: number }[], originX: number): number {
	return frames.reduce((right, frame) => Math.max(right, frame.x - originX + frame.w), Number.NEGATIVE_INFINITY);
}

export function mobileFrameId(frameId: string): string {
	return `${frameId}-mobile`;
}

export function frameKey(pageName: string, frameId: string): string {
	return `${pageName}#${frameId}`;
}

export function parseFrameKey(key: string): { pageName: string; frameId: string | undefined } {
	const [pageName, frameId] = key.split("#");
	return { pageName, frameId };
}

export function componentKey(componentName: string): string {
	return `${COMPONENT_KEY_PREFIX}${componentName}`;
}

export function componentNameFromKey(key: string): string | null {
	return key.startsWith(COMPONENT_KEY_PREFIX) ? key.slice(COMPONENT_KEY_PREFIX.length) : null;
}

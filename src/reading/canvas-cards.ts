/** Canvas cards. */
import type { App, View } from 'obsidian';

/** Parts of the canvas view that are not in the public typings. */
interface CanvasView extends View {
	canvas?: {
		nodes?: Map<string, { child?: { previewMode?: { renderer?: { rerender?: (full?: boolean) => void } } } }>;
	};
}

/**
 * When a plugin is turned on or off, Obsidian draws open notes again, but not the cards of an open canvas:
 * they would keep the plain text !((...)), or embeds that no longer work.
 */
export function rerenderCanvasCards(app: App): void {
	for (const leaf of app.workspace.getLeavesOfType('canvas')) {
		// A tab that has not been shown yet has no canvas: its cards will be drawn later
		const nodes = (leaf.view as CanvasView).canvas?.nodes;
		// Cards with files and text have a preview; images, web pages and groups do not
		nodes?.forEach((node) => node.child?.previewMode?.renderer?.rerender?.(true));
	}
}

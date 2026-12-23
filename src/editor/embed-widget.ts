import { WidgetType } from '@codemirror/view';
import type { EditorView } from '@codemirror/view';
import { Component } from 'obsidian';
import type { LinkToken } from '../core/parser';
import { buildEmbedContainer } from '../embeds/embed-renderer';
import { getPlugin } from '../runtime';

const cleanups = new WeakMap<HTMLElement, () => void>();

/** Content of !((File)) in Live Preview. */
export class BlindEmbedWidget extends WidgetType {
	/** block: shown below its source line (the cursor is on that line) instead of replacing the text. */
	constructor(
		private readonly token: LinkToken,
		private readonly sourcePath: string,
		private readonly block: boolean,
	) {
		super();
	}

	get estimatedHeight(): number {
		return this.block ? 120 : -1;
	}

	eq(other: BlindEmbedWidget): boolean {
		return (
			other.token.target === this.token.target &&
			other.token.alias === this.token.alias &&
			other.sourcePath === this.sourcePath &&
			other.block === this.block
		);
	}

	toDOM(view: EditorView): HTMLElement {
		const wrapper = buildEmbedContainer();
		const plugin = getPlugin();
		if (!plugin) return wrapper;

		const component = new Component();
		component.load();
		plugin.embeds.setup(wrapper, this.token, {
			sourcePath: this.sourcePath,
			addChild: (child) => component.addChild(child),
		});

		// The height changes when the content is loaded. At most once per frame:
		// the PDF viewer changes its DOM all the time while scrolling
		let queued = false;
		const observer = new MutationObserver(() => {
			if (queued) return;
			queued = true;
			window.requestAnimationFrame(() => {
				queued = false;
				view.requestMeasure();
			});
		});
		observer.observe(wrapper, { childList: true, subtree: true });

		// The embed sits inside an editor line that has its own indent, while a native embed draws its side line
		// before that indent. The real indent is passed to styles.css, so the line and text match the native ones
		if (!this.block) {
			window.requestAnimationFrame(() => {
				const line = wrapper.parentElement?.closest('.cm-line');
				if (!line) return;
				const style = window.getComputedStyle(line);
				const pad = style.paddingInlineStart || style.paddingLeft;
				if (pad) wrapper.style.setProperty('--blind-line-pad', pad);
			});
		}

		cleanups.set(wrapper, () => {
			observer.disconnect();
			component.unload();
		});
		return wrapper;
	}

	destroy(dom: HTMLElement): void {
		cleanups.get(dom)?.();
		cleanups.delete(dom);
	}

	ignoreEvent(): boolean {
		return true;
	}
}

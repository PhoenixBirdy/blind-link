/** Ctrl/Cmd + hover (page preview) and Ctrl/Cmd + click (new tab) on blind links in the editor. */
import type BlindLinkPlugin from '../main';
import { forEachWindow } from '../workspace';

export function registerEditorLinkEvents(plugin: BlindLinkPlugin): void {
	const { workspace } = plugin.app;
	const sourcePath = () => workspace.getActiveFile()?.path ?? '';

	const linkOf = (target: EventTarget | null) => {
		const el = target as HTMLElement | null;
		return el?.classList?.contains('blind-link-text') ? el : null;
	};

	const showPreview = (el: HTMLElement | null, event: MouseEvent | KeyboardEvent) => {
		const linktext = el?.getAttribute('data-blind-link');
		if (!el || !linktext) return;
		workspace.trigger('hover-link', {
			event,
			source: 'editor',
			hoverParent: el.parentElement,
			targetEl: el,
			linktext,
			sourcePath: sourcePath(),
		});
	};

	forEachWindow(plugin, (doc) => {
		plugin.registerDomEvent(doc, 'keydown', (e) => {
			if (e.key !== 'Control' && e.key !== 'Meta') return;
			showPreview(doc.querySelector<HTMLElement>('.blind-link-text:hover'), e);
		});

		plugin.registerDomEvent(doc, 'mouseover', (e) => {
			if (e.ctrlKey || e.metaKey) showPreview(linkOf(e.target), e);
		});

		plugin.registerDomEvent(doc, 'mousedown', (e) => {
			if (!(e.ctrlKey || e.metaKey) || (e.button !== 0 && e.button !== 2)) return;
			const linktext = linkOf(e.target)?.getAttribute('data-blind-link');
			if (!linktext) return;
			e.preventDefault();
			e.stopPropagation();
			void workspace.openLinkText(linktext, sourcePath(), true);
		});
	});
}

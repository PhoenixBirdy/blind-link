/** Which links are shown as unresolved. */
import type { App } from 'obsidian';
import { resolveBlindTargetAny } from '../core/resolver';
import { allDocuments, getSourcePathFor } from '../workspace';

/**
 * Inside a blind embed Obsidian does not mark native links to missing files as unresolved, so it is done here.
 * The plugin's own mark has data-blind-flagged and is removed when the file appears; marks of Obsidian are kept.
 */
export function markNativeLinks(app: App, root: HTMLElement, sourcePath: string): void {
	root.querySelectorAll<HTMLElement>('a.internal-link:not(.blind-link)').forEach((a) => {
		const href = a.getAttribute('data-href') || a.getAttribute('href') || '';
		if (!href) return;
		if (!resolveBlindTargetAny(app, href, [sourcePath, getSourcePathFor(app, a), ''])) {
			a.classList.add('is-unresolved');
			a.dataset.blindFlagged = '1';
		} else if (a.dataset.blindFlagged) {
			a.classList.remove('is-unresolved');
			delete a.dataset.blindFlagged;
		}
	});
}

/** Recalculates the status of rendered links by their real place in the document. */
export function refreshReadingLinks(app: App): void {
	for (const doc of allDocuments(app)) {
		doc.querySelectorAll<HTMLElement>('a.blind-link').forEach((a) => {
			const href = a.getAttribute('data-href') ?? '';
			const file = resolveBlindTargetAny(app, href, [a.dataset.blindSource, getSourcePathFor(app, a), '']);
			a.classList.toggle('is-unresolved', !file);
		});
		doc.querySelectorAll<HTMLElement>('.blind-embed-native-container').forEach((wrapper) => {
			markNativeLinks(app, wrapper, wrapper.dataset.blindRoot ?? '');
		});
	}
}

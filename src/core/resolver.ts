/** Finds the file a blind link points to. */
import type { App, TFile } from 'obsidian';

/**
 * target is "path[#subpath]" without an alias.
 * As with native links, a missing heading or block does not make a link unresolved: only the file matters.
 */
export function resolveBlindTarget(app: App, target: string, sourcePath: string): TFile | null {
	const hash = target.indexOf('#');
	const path = (hash === -1 ? target : target.slice(0, hash)).trim();
	if (!path) {
		if (hash === -1) return null; // empty link
		// ((#Heading)) points inside the current note
		return sourcePath ? app.vault.getFileByPath(sourcePath) : null;
	}
	return app.metadataCache.getFirstLinkpathDest(path, sourcePath || '');
}

/**
 * A link is alive if it resolves from at least one of the possible source paths:
 * inside embeds Obsidian does not always pass the path of the note one would expect.
 */
export function resolveBlindTargetAny(
	app: App,
	target: string,
	sourcePaths: (string | null | undefined)[],
): TFile | null {
	for (const source of new Set(sourcePaths.map((path) => path ?? ''))) {
		const file = resolveBlindTarget(app, target, source);
		if (file) return file;
	}
	return null;
}

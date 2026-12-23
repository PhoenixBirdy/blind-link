/** Updates blind links when a file is renamed or moved, and when a heading is changed. */
import { Notice, TFile } from 'obsidian';
import type { App } from 'obsidian';
import {
	cleanHeadingForLink,
	diffHeadings,
	linkPathMatchesOld,
	replaceHeadingInContent,
	replaceLinkPath,
	rewriteBlindLinks,
	splitLinkPath,
} from '../core/rewrite';
import type { LinkDecision } from '../core/rewrite';
import { t } from '../i18n';
import type BlindLinkPlugin from '../main';

interface PendingHeadings {
	base: string[];
	timer: number;
}

const RENAME_DELAY_MS = 400;
/** Time for the user to finish typing a heading. */
const HEADING_DELAY_MS = 2000;

export class LinkUpdater {
	private readonly app: App;
	private renameQueue: { file: TFile; oldPath: string }[] = [];
	private renameTimer = 0;
	/** Path to the last known headings of the file. */
	private readonly headings = new Map<string, string[]>();
	private readonly pending = new Map<string, PendingHeadings>();

	constructor(private readonly plugin: BlindLinkPlugin) {
		this.app = plugin.app;
	}

	register(): void {
		const { plugin, app } = this;
		app.workspace.onLayoutReady(() => {
			for (const file of app.vault.getMarkdownFiles()) this.headings.set(file.path, this.headingsOf(file));
		});
		plugin.registerEvent(
			app.vault.on('rename', (file, oldPath) => {
				if (file instanceof TFile) this.onRename(file, oldPath);
			}),
		);
		plugin.registerEvent(
			app.vault.on('delete', (file) => {
				this.headings.delete(file.path);
				window.clearTimeout(this.pending.get(file.path)?.timer);
				this.pending.delete(file.path);
			}),
		);
		plugin.registerEvent(app.metadataCache.on('changed', (file) => this.onChanged(file)));
		plugin.register(() => {
			window.clearTimeout(this.renameTimer);
			this.pending.forEach((p) => window.clearTimeout(p.timer));
		});
	}

	/** Headings without a block id: "Title ^abc123" is linked as "Title". */
	private headingsOf(file: TFile): string[] {
		const headings = this.app.metadataCache.getFileCache(file)?.headings ?? [];
		return headings.map((h) => h.heading.replace(/\s*\^[A-Za-z0-9-]+\s*$/, ''));
	}

	private onRename(file: TFile, oldPath: string): void {
		const known = this.headings.get(oldPath);
		if (known) {
			this.headings.delete(oldPath);
			this.headings.set(file.path, known);
		}
		const pending = this.pending.get(oldPath);
		if (pending) {
			this.pending.delete(oldPath);
			window.clearTimeout(pending.timer);
			this.scheduleHeadings(file.path, pending);
		}
		if (oldPath === file.path) return;
		// Respect the Obsidian setting "Automatically update internal links"
		if (this.app.vault.getConfig?.('alwaysUpdateLinks') === false) return;
		this.renameQueue.push({ file, oldPath });
		window.clearTimeout(this.renameTimer);
		this.renameTimer = window.setTimeout(() => void this.flushRenames(), RENAME_DELAY_MS);
	}

	private onChanged(file: TFile): void {
		if (file.extension !== 'md') return;
		const now = this.headingsOf(file);
		const before = this.headings.get(file.path);
		this.headings.set(file.path, now);
		if (!before) return;
		if (before.length === now.length && before.every((h, i) => h === now[i])) return;
		const pending = this.pending.get(file.path) ?? { base: before, timer: 0 };
		window.clearTimeout(pending.timer);
		this.scheduleHeadings(file.path, pending);
	}

	private scheduleHeadings(path: string, pending: PendingHeadings): void {
		pending.timer = window.setTimeout(() => void this.flushHeadings(path), HEADING_DELAY_MS);
		this.pending.set(path, pending);
	}

	private async flushRenames(): Promise<void> {
		const queue = this.renameQueue.splice(0);
		if (!queue.length || this.plugin.unloaded) return;
		const { metadataCache } = this.app;
		const result = await this.rewriteVault((source) => (token, content) => {
			if (token.contentFrom === token.contentTo) return null;
			const { path } = splitLinkPath(content);
			if (!path) return null;
			for (const { file, oldPath } of queue) {
				if (!linkPathMatchesOld(path, oldPath)) continue;
				// The link still works, for example the name is the same after a move
				if (metadataCache.getFirstLinkpathDest(path, source.path)) continue;
				const newPath = metadataCache.fileToLinktext(file, source.path, file.extension === 'md');
				if (!newPath || newPath === path) continue;
				return replaceLinkPath(content, newPath);
			}
			return null;
		});
		if (result.links) new Notice(t('notice.linksUpdated', result));
	}

	private async flushHeadings(path: string): Promise<void> {
		const pending = this.pending.get(path);
		this.pending.delete(path);
		if (!pending || this.plugin.unloaded) return;
		const target = this.app.vault.getFileByPath(path);
		if (!target) return;
		const changes = diffHeadings(pending.base, this.headingsOf(target));
		if (!changes.length) return;

		const result = await this.rewriteVault((source) => (token, content) => {
			if (token.subKind !== 'heading') return null;
			const { path: linkPath } = splitLinkPath(content);
			// ((#Heading)) is a link inside the same file
			const dest = linkPath ? this.app.metadataCache.getFirstLinkpathDest(linkPath, source.path) : source;
			if (dest !== target) return null;
			let current: string | null = null;
			for (const change of changes) {
				current = replaceHeadingInContent(current ?? content, change.from, cleanHeadingForLink(change.to)) ?? current;
			}
			return current;
		});
		if (result.links) new Notice(t('notice.headingLinksUpdated', result));
	}

	/** Rewrites links in all notes. Files without changes are not written. */
	private async rewriteVault(decideFor: (source: TFile) => LinkDecision): Promise<{ links: number; files: number }> {
		const result = { links: 0, files: 0 };
		for (const file of this.app.vault.getMarkdownFiles()) {
			try {
				const decide = decideFor(file);
				const content = await this.app.vault.cachedRead(file);
				if (!content.includes('((') || rewriteBlindLinks(content, decide).count === 0) continue;
				let count = 0;
				await this.app.vault.process(file, (data) => {
					const res = rewriteBlindLinks(data, decide);
					count = res.count;
					return res.text;
				});
				if (count) {
					result.files++;
					result.links += count;
				}
			} catch (e) {
				console.error('Blind Link: could not update links in', file.path, e);
			}
		}
		return result;
	}
}

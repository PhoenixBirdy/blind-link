/** Puts back the quotes around ((link)) that Obsidian drops when a property is edited. */
import { MarkdownView } from 'obsidian';
import type { App, TFile } from 'obsidian';
import { quoteBlindFrontmatter } from '../core/frontmatter';
import type BlindLinkPlugin from '../main';
import { allDocuments } from '../workspace';

/** Obsidian writes the file some time after the edit. */
const EDIT_WINDOW_MS = 20000;

export class FrontmatterQuotes {
	private readonly app: App;
	private readonly timers = new Map<string, number>();
	private editedUntil = 0;

	constructor(private readonly plugin: BlindLinkPlugin) {
		this.app = plugin.app;
	}

	register(): void {
		this.plugin.registerEvent(this.app.metadataCache.on('changed', (file) => this.schedule(file)));
		this.plugin.register(() => this.timers.forEach((id) => window.clearTimeout(id)));
	}

	/** A property was edited: only after that the plugin may change frontmatter. */
	markEdited(): void {
		this.editedUntil = Date.now() + EDIT_WINDOW_MS;
	}

	schedule(file: TFile | null, tries = 0): void {
		if (file?.extension !== 'md' || this.plugin.unloaded) return;
		window.clearTimeout(this.timers.get(file.path));
		this.timers.set(
			file.path,
			window.setTimeout(() => {
				this.timers.delete(file.path);
				void this.fix(file, tries);
			}, 700),
		);
	}

	private async fix(file: TFile, tries: number): Promise<void> {
		if (this.plugin.unloaded || Date.now() > this.editedUntil) return;
		// In Source mode the user writes YAML, nothing is changed there
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (view?.getMode() === 'source' && !view.containerEl.querySelector('.markdown-source-view.is-live-preview')) return;
		// The file is not touched while a property is being edited
		if (allDocuments(this.app).some((doc) => doc.activeElement?.closest('.metadata-property-value'))) {
			if (tries < 20) this.schedule(file, tries + 1);
			return;
		}
		try {
			const data = await this.app.vault.read(file);
			if (quoteBlindFrontmatter(data) === null) return;
			await this.app.vault.process(file, (current) => quoteBlindFrontmatter(current) ?? current);
		} catch (e) {
			console.error('Blind Link: could not restore the quotes of a property', e);
		}
	}
}

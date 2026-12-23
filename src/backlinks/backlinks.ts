/** Index of blind links and everything around the backlinks panel. */
import { TFile } from 'obsidian';
import type { App, WorkspaceLeaf } from 'obsidian';
import { collectBlindLinks } from '../core/backlinks';
import type { BlindLinkMatch } from '../core/backlinks';
import { t } from '../i18n';
import type BlindLinkPlugin from '../main';
import { BACKLINKS_ICON, BACKLINKS_VIEW, BlindBacklinksView } from './backlinks-view';

export interface BacklinkGroup {
	file: TFile;
	matches: BlindLinkMatch[];
}

export class Backlinks {
	private readonly app: App;
	/** File path to its blind links. null until the panel is opened for the first time. */
	private index: Map<string, BlindLinkMatch[]> | null = null;
	private building: Promise<void> | null = null;
	private ribbonEl: HTMLElement | null = null;

	constructor(private readonly plugin: BlindLinkPlugin) {
		this.app = plugin.app;
	}

	register(): void {
		const { plugin, app } = this;
		plugin.registerView(BACKLINKS_VIEW, (leaf) => new BlindBacklinksView(leaf, this));
		plugin.addCommand({
			id: 'open-blind-backlinks',
			name: t('bl.open'),
			callback: () => void this.open(),
		});
		this.applyRibbon();

		// The index is kept up to date only after it was built
		plugin.registerEvent(
			app.metadataCache.on('changed', (file, data) => {
				if (!this.index || file.extension !== 'md') return;
				this.setLinks(this.index, file.path, data);
				this.refreshViews();
			}),
		);
		plugin.registerEvent(
			app.vault.on('delete', (file) => {
				this.index?.delete(file.path);
				this.refreshViews();
			}),
		);
		plugin.registerEvent(
			app.vault.on('rename', (file, oldPath) => {
				const links = this.index?.get(oldPath);
				if (links) {
					this.index?.delete(oldPath);
					this.index?.set(file.path, links);
				}
				this.refreshViews();
			}),
		);
		plugin.registerEvent(app.vault.on('create', () => this.refreshViews()));
		plugin.registerEvent(app.workspace.on('file-open', () => this.refreshViews()));
	}

	applyRibbon(): void {
		if (!this.plugin.settings.ribbonIcon) {
			this.ribbonEl?.remove();
			this.ribbonEl = null;
			return;
		}
		this.ribbonEl ??= this.plugin.addRibbonIcon(BACKLINKS_ICON, t('bl.open'), () => void this.open());
		this.ribbonEl.setAttribute('aria-label', t('bl.open'));
	}

	async open(): Promise<void> {
		const { workspace } = this.app;
		let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(BACKLINKS_VIEW)[0] ?? null;
		if (!leaf) {
			leaf = workspace.getRightLeaf(false);
			if (!leaf) return;
			await leaf.setViewState({ type: BACKLINKS_VIEW, active: true });
		}
		await workspace.revealLeaf(leaf);
	}

	refreshViews(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(BACKLINKS_VIEW)) {
			if (leaf.view instanceof BlindBacklinksView) leaf.view.scheduleRender();
		}
	}

	private setLinks(index: Map<string, BlindLinkMatch[]>, path: string, content: string): void {
		const links = collectBlindLinks(content);
		if (links.length) index.set(path, links);
		else index.delete(path);
	}

	/** Resolves when the index is complete. */
	async ensureIndex(): Promise<void> {
		if (!this.index) {
			this.index = new Map<string, BlindLinkMatch[]>();
			this.building = this.buildIndex(this.index);
		}
		await this.building;
	}

	private async buildIndex(index: Map<string, BlindLinkMatch[]>): Promise<void> {
		for (const file of this.app.vault.getMarkdownFiles()) {
			try {
				this.setLinks(index, file.path, await this.app.vault.cachedRead(file));
			} catch (e) {
				console.error('Blind Link: could not read a file for backlinks', file.path, e);
			}
		}
	}

	/** Notes with blind links to the file, sorted by name. */
	linksTo(file: TFile): BacklinkGroup[] {
		const groups: BacklinkGroup[] = [];
		for (const [sourcePath, links] of this.index ?? []) {
			if (sourcePath === file.path) continue;
			const matches = links.filter(
				(link) => this.app.metadataCache.getFirstLinkpathDest(link.path, sourcePath)?.path === file.path,
			);
			if (!matches.length) continue;
			const source = this.app.vault.getFileByPath(sourcePath);
			if (source) groups.push({ file: source, matches });
		}
		return groups.sort((a, b) => a.file.basename.localeCompare(b.file.basename));
	}
}

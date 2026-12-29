import { Plugin } from 'obsidian';
import { Backlinks } from './backlinks/backlinks';
import { registerDebugCommands } from './debug/commands';
import { blindEditorExtension } from './editor/decorations';
import { registerEditorLinkEvents } from './editor/hover-and-click';
import { refreshEffect } from './editor/state';
import { EmbedRenderer } from './embeds/embed-renderer';
import { FrontmatterQuotes } from './properties/frontmatter-quotes';
import { PropertyEditing } from './properties/property-editing';
import { PropertyLinks } from './properties/property-links';
import { rerenderCanvasCards } from './reading/canvas-cards';
import { refreshReadingLinks } from './reading/link-status';
import { ReadingMode } from './reading/reading-mode';
import { setPlugin } from './runtime';
import { applyAppearance, clearAppearance } from './settings/appearance';
import { DEFAULT_SETTINGS } from './settings/settings';
import type { BlindLinkSettings } from './settings/settings';
import { BlindLinkSettingTab } from './settings/settings-tab';
import { BlindLinkSuggest } from './suggest/link-suggest';
import { LinkUpdater } from './updater/link-updater';

export default class BlindLinkPlugin extends Plugin {
	settings: BlindLinkSettings = { ...DEFAULT_SETTINGS };
	suggest!: BlindLinkSuggest;
	embeds!: EmbedRenderer;
	/** Timers and async work that end after the plugin is disabled must not do anything. */
	unloaded = false;

	private backlinks!: Backlinks;
	private propertyLinks!: PropertyLinks;
	private refreshTimer = 0;
	private readingTimer = 0;

	async onload(): Promise<void> {
		setPlugin(this);
		await this.loadSettings();
		this.addSettingTab(new BlindLinkSettingTab(this));

		applyAppearance(this.app, this.settings);
		this.registerEvent(
			this.app.workspace.on('window-open', (win) => applyAppearance(this.app, this.settings, win.doc)),
		);

		// Editor
		this.embeds = new EmbedRenderer(this.app);
		this.registerEditorExtension(blindEditorExtension);
		this.suggest = new BlindLinkSuggest(this.app);
		this.registerEditorSuggest(this.suggest);
		registerEditorLinkEvents(this);

		// Reading view
		const reading = new ReadingMode(this.app, this.embeds, () => this.scheduleReadingRefresh());
		this.registerMarkdownPostProcessor((element, ctx) => reading.process(element, ctx));
		// At startup the cards are drawn after the plugin is loaded, so there is nothing to draw again
		if (this.app.workspace.layoutReady) rerenderCanvasCards(this.app);

		// Properties
		const quotes = new FrontmatterQuotes(this);
		quotes.register();
		this.propertyLinks = new PropertyLinks(this);
		this.propertyLinks.register();
		new PropertyEditing(this, quotes).register();

		// Link targets may appear or disappear
		const refresh = () => this.scheduleRefresh();
		this.registerEvent(this.app.vault.on('create', refresh));
		this.registerEvent(this.app.vault.on('delete', refresh));
		this.registerEvent(this.app.vault.on('rename', refresh));
		this.registerEvent(this.app.metadataCache.on('resolved', refresh));

		new LinkUpdater(this).register();

		this.backlinks = new Backlinks(this);
		this.backlinks.register();

		if (__DEV__) registerDebugCommands(this);
	}

	onunload(): void {
		this.unloaded = true;
		window.clearTimeout(this.refreshTimer);
		window.clearTimeout(this.readingTimer);
		this.embeds?.unload();
		clearAppearance(this.app, this.settings);
		setPlugin(null);
		rerenderCanvasCards(this.app);
	}

	async loadSettings(): Promise<void> {
		const saved = (await this.loadData()) as Partial<BlindLinkSettings> | null;
		this.settings = { ...DEFAULT_SETTINGS, ...saved };
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		applyAppearance(this.app, this.settings);
		this.backlinks.applyRibbon();
		this.backlinks.refreshViews(); // the language could change
	}

	private scheduleRefresh(): void {
		if (this.refreshTimer) return;
		this.refreshTimer = window.setTimeout(() => {
			this.refreshTimer = 0;
			this.refreshAll();
		}, 300);
	}

	private scheduleReadingRefresh(): void {
		if (this.readingTimer) return;
		this.readingTimer = window.setTimeout(() => {
			this.readingTimer = 0;
			refreshReadingLinks(this.app);
		}, 150);
	}

	/** Checks again which links are unresolved, everywhere. */
	private refreshAll(): void {
		refreshReadingLinks(this.app);
		this.app.workspace.iterateAllLeaves((leaf) => {
			const view = leaf.view as { editor?: { cm?: { dispatch?: (spec: object) => void } } };
			view?.editor?.cm?.dispatch?.({ effects: refreshEffect.of(null) });
		});
		this.propertyLinks.scan();
	}
}

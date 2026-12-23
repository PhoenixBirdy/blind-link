import { PluginSettingTab, Setting, requireApiVersion } from 'obsidian';
import type { ColorComponent, SettingDefinitionItem, SettingDefinitionRender, ToggleComponent } from 'obsidian';
import { t, uiLanguage } from '../i18n';
import type { StringKey } from '../i18n/en';
import type BlindLinkPlugin from '../main';
import { nativeLinkColorHex } from './appearance';
import { ConfirmModal } from './confirm-modal';
import { DEFAULT_SETTINGS } from './settings';

const FALLBACK_COLOR = '#7f6df2';

interface Section {
	heading?: string;
	rows: SettingDefinitionRender[];
}

/**
 * The rows are described once. Obsidian 1.13 and later draws them itself and finds them in the settings search;
 * for older versions display() draws the same rows.
 */
export class BlindLinkSettingTab extends PluginSettingTab {
	/** Empty places as wide as the color picker: they keep the controls of all rows in one line. */
	private spacers: HTMLElement[] = [];
	private alwaysToggle: ToggleComponent | null = null;

	constructor(private readonly plugin: BlindLinkPlugin) {
		super(plugin.app, plugin);
	}

	private sections(): Section[] {
		const row = (name: StringKey, desc: StringKey, render: (row: Setting) => void): SettingDefinitionRender => ({
			name: t(name),
			desc: t(desc),
			render: (setting) => {
				setting.settingEl.classList.add('blind-setting-row');
				render(setting);
			},
		});
		return [
			{
				rows: [
					row('set.language', 'set.language.desc', (setting) => this.addLanguage(setting)),
					row('set.reset', 'set.reset.desc', (setting) => this.addReset(setting)),
				],
			},
			{
				heading: t('sec.appearance'),
				rows: [
					row('set.linkColor', 'set.linkColor.desc', (setting) => this.addColor(setting)),
					row('set.underline', 'set.underline.desc', (setting) => this.addUnderlineStyle(setting)),
					row('set.always', 'set.always.desc', (setting) => this.addAlwaysUnderline(setting)),
					row('set.embedLine', 'set.embedLine.desc', (setting) => this.addEmbedLine(setting)),
				],
			},
			{
				heading: t('sec.backlinks'),
				rows: [row('set.ribbon', 'set.ribbon.desc', (setting) => this.addRibbon(setting))],
			},
		];
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return this.sections().flatMap(({ heading, rows }): SettingDefinitionItem[] =>
			heading ? [{ type: 'group', heading, items: rows }] : rows,
		);
	}

	/** Obsidian before 1.13. */
	display(): void {
		this.draw();
	}

	private draw(): void {
		this.containerEl.empty();
		for (const { heading, rows } of this.sections()) {
			if (heading) new Setting(this.containerEl).setName(heading).setHeading();
			for (const { name, desc, render } of rows) {
				const setting = new Setting(this.containerEl).setName(name).setDesc(desc ?? '');
				(render as (setting: Setting) => void)(setting);
			}
		}
	}

	/** Draws the tab again: the texts or all values have changed. */
	private redraw(): void {
		if (requireApiVersion('1.13.0')) this.update();
		else this.draw();
	}

	private addSpacer(row: Setting): void {
		this.spacers.push(row.controlEl.createDiv({ cls: 'blind-setting-spacer' }));
	}

	private addDropdown<T extends string>(
		row: Setting,
		options: Record<T, string>,
		value: T,
		onChange: (value: T) => Promise<void>,
	): void {
		row.addDropdown((dropdown) => {
			dropdown.selectEl.classList.add('blind-setting-dropdown');
			dropdown
				.addOptions(options)
				.setValue(value)
				.onChange((v) => onChange(v as T));
		});
	}

	private addLanguage(row: Setting): void {
		const { plugin } = this;
		const options = { system: t('opt.system'), en: 'English', ru: 'Русский' };
		this.addDropdown(row, options, plugin.settings.language, async (value) => {
			const before = uiLanguage();
			plugin.settings.language = value;
			await plugin.saveSettings();
			// Drawn again only if the texts really change
			if (uiLanguage() !== before) this.redraw();
		});
		this.addSpacer(row);
	}

	private addReset(row: Setting): void {
		const { plugin } = this;
		const reset = async () => {
			plugin.settings = { ...DEFAULT_SETTINGS };
			await plugin.saveSettings();
			this.redraw();
		};
		row.addButton((button) => {
			button.buttonEl.classList.add('blind-setting-dropdown', 'blind-setting-button');
			button
				.setButtonText(t('btn.reset'))
				.setClass('mod-warning')
				.onClick(() => {
					new ConfirmModal(this.app, t('modal.reset.title'), t('modal.reset.text'), t('btn.reset'), reset).open();
				});
		});
		this.addSpacer(row);
	}

	/** The place of the color picker is always reserved, so the dropdown does not move. */
	private addColor(row: Setting): void {
		const { plugin } = this;
		const { settings } = plugin;
		let picker: ColorComponent | null = null;
		let pickerEl: Element | null = null;
		const showPicker = () => pickerEl?.classList.toggle('blind-hidden', settings.linkColorMode !== 'custom');

		const options = { native: t('opt.native'), custom: t('opt.custom') };
		this.addDropdown(row, options, settings.linkColorMode, async (value) => {
			settings.linkColorMode = value;
			// The first custom color is the current color of native links
			if (value === 'custom' && !settings.linkColor) {
				settings.linkColor = nativeLinkColorHex(this.app) || FALLBACK_COLOR;
				picker?.setValue(settings.linkColor);
			}
			showPicker();
			await plugin.saveSettings();
		});
		row.addColorPicker((color) => {
			picker = color;
			color.setValue(settings.linkColor || FALLBACK_COLOR).onChange(async (value) => {
				settings.linkColor = value;
				await plugin.saveSettings();
			});
		});
		pickerEl = row.controlEl.lastElementChild;
		pickerEl?.classList.add('blind-setting-picker');
		showPicker();

		// All rows are drawn by the next frame
		window.requestAnimationFrame(() => {
			const width = pickerEl?.getBoundingClientRect().width;
			this.spacers = this.spacers.filter((spacer) => spacer.isConnected);
			if (width) this.spacers.forEach((spacer) => spacer.setCssStyles({ width: `${width}px` }));
		});
	}

	private lineStyleOptions() {
		return {
			none: t('opt.none'),
			solid: t('opt.solid'),
			dashed: t('opt.dashed'),
			dotted: t('opt.dotted'),
		};
	}

	private addUnderlineStyle(row: Setting): void {
		const { plugin } = this;
		this.addDropdown(row, this.lineStyleOptions(), plugin.settings.underlineStyle, async (value) => {
			plugin.settings.underlineStyle = value;
			this.alwaysToggle?.setDisabled(value === 'none');
			await plugin.saveSettings();
		});
		this.addSpacer(row);
	}

	private addAlwaysUnderline(row: Setting): void {
		const { plugin } = this;
		row.addToggle((toggle) => {
			this.alwaysToggle = toggle;
			toggle.setValue(plugin.settings.underlineAlways).onChange(async (value) => {
				plugin.settings.underlineAlways = value;
				await plugin.saveSettings();
			});
			toggle.setDisabled(plugin.settings.underlineStyle === 'none');
		});
		this.addSpacer(row);
	}

	private addEmbedLine(row: Setting): void {
		const { plugin } = this;
		const options = { link: t('opt.sameAsLink'), ...this.lineStyleOptions() };
		this.addDropdown(row, options, plugin.settings.embedLineStyle, async (value) => {
			plugin.settings.embedLineStyle = value;
			await plugin.saveSettings();
		});
		this.addSpacer(row);
	}

	private addRibbon(row: Setting): void {
		const { plugin } = this;
		row.addToggle((toggle) =>
			toggle.setValue(plugin.settings.ribbonIcon).onChange(async (value) => {
				plugin.settings.ribbonIcon = value;
				await plugin.saveSettings();
			}),
		);
		this.addSpacer(row);
	}
}

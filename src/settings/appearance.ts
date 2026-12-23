/**
 * Look of blind links: classes and variables on <body>. The rules themselves are in styles.css.
 */
import type { App } from 'obsidian';
import { allDocuments } from '../workspace';
import type { BlindLinkSettings } from './settings';

const CUSTOM_COLOR_CLASS = 'blind-link-custom-color';
/** The line is transparent rather than removed, so the text of the embed does not move. */
const EMBED_LINE_HIDDEN_CLASS = 'blind-embed-line-hidden';

function appearanceVars(s: BlindLinkSettings): Record<string, string> {
	const visible = s.underlineStyle !== 'none';
	const lineStyle = visible ? s.underlineStyle : 'solid';
	const embedStyle = s.embedLineStyle === 'link' ? s.underlineStyle : s.embedLineStyle;
	return {
		'--blind-link-custom-color': s.linkColorMode === 'custom' ? s.linkColor : '',
		'--blind-underline-rest': visible && s.underlineAlways ? 'underline' : 'none',
		'--blind-underline-hover': visible ? 'underline' : 'none',
		'--blind-underline-style-rest': lineStyle,
		'--blind-underline-style-hover': lineStyle,
		'--blind-embed-line-style': embedStyle === 'none' ? 'solid' : embedStyle,
	};
}

export function applyAppearance(app: App, s: BlindLinkSettings, onlyDoc?: Document): void {
	const embedStyle = s.embedLineStyle === 'link' ? s.underlineStyle : s.embedLineStyle;
	for (const { body } of onlyDoc ? [onlyDoc] : allDocuments(app)) {
		body.classList.toggle(CUSTOM_COLOR_CLASS, s.linkColorMode === 'custom' && !!s.linkColor);
		body.classList.toggle(EMBED_LINE_HIDDEN_CLASS, embedStyle === 'none');
		// An empty value removes the variable
		for (const [name, value] of Object.entries(appearanceVars(s))) body.style.setProperty(name, value);
	}
}

export function clearAppearance(app: App, s: BlindLinkSettings): void {
	for (const { body } of allDocuments(app)) {
		body.classList.remove(CUSTOM_COLOR_CLASS, EMBED_LINE_HIDDEN_CLASS);
		for (const name of Object.keys(appearanceVars(s))) body.style.removeProperty(name);
	}
}

/** Any CSS color to #rrggbb, or '' if it is not a color. */
function cssColorToHex(value: string, body: HTMLElement): string {
	if (!value) return '';
	const probe = body.createSpan();
	probe.setCssProps({ color: value });
	const rgb = window.getComputedStyle(probe).color;
	probe.remove();
	const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(rgb);
	if (!m) return '';
	return '#' + m.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, '0')).join('');
}

/**
 * Color of native links as #rrggbb.
 * Obsidian keeps the accent color as HEX, but in CSS it is hsl() rounded to integers: 220,120,0 becomes 219,121,0.
 * When links have the accent color, the exact value from the Obsidian settings is returned.
 */
export function nativeLinkColorHex(app: App): string {
	const { body } = app.workspace.rootSplit.doc;
	const link = cssColorToHex(window.getComputedStyle(body).getPropertyValue('--link-color').trim(), body);
	const setting = app.vault.getConfig?.('accentColor');
	const accent = typeof setting === 'string' ? cssColorToHex(setting, body) : '';
	if (link && accent) {
		const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
		const accentChannels = channels(accent);
		if (channels(link).every((v, i) => Math.abs(v - accentChannels[i]) <= 3)) return accent;
	}
	return link;
}

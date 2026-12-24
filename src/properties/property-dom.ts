/** Classes of the native property editor and small DOM helpers. */
import { parseLinks } from '../core/parser';
import type { LinkToken } from '../core/parser';

export const FIELD = '.metadata-input-longtext';

export function fieldOf(target: EventTarget | null): HTMLElement | null {
	return (target as Element | null)?.closest?.<HTMLElement>(FIELD) ?? null;
}

export function propertyKeyOf(field: HTMLElement): string | null {
	return field.closest('.metadata-property')?.getAttribute('data-property-key') ?? null;
}

/**
 * Marks the window while a blind link is edited in a property: styles.css hides the native suggestion then.
 * Must be called after every change of the focus, of the class "blind-link-field" and of the popup.
 */
export function updateNativeSuggest(doc: Document): void {
	const editing = !!doc.activeElement?.matches(`${FIELD}.blind-link-field`);
	const popupOpen = !!doc.querySelector('.blind-prop-popup');
	doc.body.classList.toggle('blind-hide-native-suggest', editing || popupOpen);
}

/** The field itself, or its replacement if Obsidian has created it again. */
export function liveField(field: HTMLElement, key: string | null): HTMLElement | null {
	if (field.isConnected) return field;
	if (!key) return null;
	const selector = `.metadata-property[data-property-key="${CSS.escape(key)}"] ${FIELD}`;
	return field.ownerDocument.querySelector<HTMLElement>(selector);
}

/** The link, if the text is one closed link and nothing else. */
export function singleLink(text: string): LinkToken | null {
	const tokens = parseLinks(text);
	if (tokens.length !== 1 || !tokens[0].closed) return null;
	const around = text.slice(0, tokens[0].from) + text.slice(tokens[0].to);
	return around.trim() === '' ? tokens[0] : null;
}

/** Stops an event completely, so that the native handlers do not get it. */
export function swallow(e: Event): void {
	e.preventDefault();
	e.stopPropagation();
	e.stopImmediatePropagation();
}

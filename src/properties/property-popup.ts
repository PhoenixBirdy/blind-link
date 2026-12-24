/**
 * Suggestion for a property field. It is built on native classes, so it looks like the native one.
 * There is one popup for all fields: Obsidian may create the field again, so events are caught on the window
 * and the popup switches to the field that is being edited.
 */
import { debugLog } from '../debug/log';
import { parseLinks } from '../core/parser';
import type BlindLinkPlugin from '../main';
import { renderSuggestItem } from '../suggest/render';
import { LINK_HINTS, isFileModeQuery } from '../suggest/types';
import type { SuggestItem } from '../suggest/types';
import { getFileFor } from '../workspace';
import { fieldOf, propertyKeyOf, swallow, updateNativeSuggest } from './property-dom';
import { ensureSelection, getSelectionOffsets, setCaretOffset, setSelectionOffsets } from './selection';

export interface PropertyLinkContext {
	query: string;
	/** Start of the link content. */
	start: number;
	/** End of the text that the suggestion replaces. */
	caret: number;
	/** Text of the field at this moment. */
	text: string;
}

/**
 * The link the user works with.
 *  - The cursor is inside a link: the query is the text before the cursor, as in the editor.
 *  - The link is selected: the query is all of its content, so the list depends on the kind of the link.
 */
export function propertyLinkContext(field: HTMLElement): PropertyLinkContext | null {
	const text = field.textContent ?? '';
	const sel = getSelectionOffsets(field);
	if (!sel) return null;
	const collapsed = sel.start === sel.end;
	const token = parseLinks(text).find((x) =>
		collapsed ? sel.start >= x.contentFrom && sel.start <= x.contentTo : sel.start < x.to && sel.end > x.from,
	);
	if (!token) return null;
	const caret = collapsed ? sel.start : token.contentTo;
	return { query: text.slice(token.contentFrom, caret), start: token.contentFrom, caret, text };
}

type ApplySuggestion = (
	field: HTMLElement,
	item: SuggestItem,
	context: PropertyLinkContext | null,
	viaTab: boolean,
) => void;

export class PropertyPopup {
	private field: HTMLElement | null = null;
	private items: SuggestItem[] = [];
	private rows: HTMLElement[] = [];
	private index = 0;
	/** An item was chosen with the arrow keys, so Tab must take exactly this item. */
	private moved = false;
	private context: PropertyLinkContext | null = null;
	private el: HTMLElement | null = null;
	/** Grows with every update: outdated async results are dropped. */
	private token = 0;
	private timer = 0;

	constructor(
		private readonly plugin: BlindLinkPlugin,
		private readonly apply: ApplySuggestion,
	) {}

	isOpenFor(field: HTMLElement): boolean {
		return this.field === field && !!this.el;
	}

	attach(field: HTMLElement): void {
		if (this.field === field) return;
		this.close();
		this.field = field;
	}

	scheduleUpdate(): void {
		window.clearTimeout(this.timer);
		this.timer = window.setTimeout(() => void this.update(), 30);
	}

	scheduleBlurClose(): void {
		window.setTimeout(() => {
			if (fieldOf(this.field?.ownerDocument.activeElement ?? null) !== this.field) this.close();
		}, 150);
	}

	async update(): Promise<void> {
		const field = this.field;
		if (!field) return;
		try {
			await this.buildList(field);
		} catch (e) {
			console.error('Blind Link: property suggestion failed', e);
			this.close();
		}
	}

	private async buildList(field: HTMLElement): Promise<void> {
		if (this.plugin.unloaded) {
			this.close();
			return;
		}
		field.classList.toggle('blind-link-field', (field.textContent ?? '').includes('(('));
		updateNativeSuggest(field.ownerDocument);
		const context = propertyLinkContext(field);
		if (!context) {
			this.close();
			return;
		}
		const mine = ++this.token;
		const items = await this.plugin.suggest.getSuggestions({
			query: context.query,
			file: getFileFor(this.plugin.app, field),
			editor: null,
		});
		const stale = mine !== this.token || this.field !== field;
		debugLog(() => `update query=${JSON.stringify(context.query)} items=${items.length} stale=${stale}`);
		if (stale) return;
		if (!items.length) {
			this.close();
			return;
		}
		this.items = items;
		this.index = 0;
		this.moved = false;
		this.context = context;
		this.render(field, isFileModeQuery(context.query));
	}

	private render(field: HTMLElement, showHints: boolean): void {
		this.removeEl();
		const container = createDiv({ cls: 'suggestion-container mod-property-value blind-prop-popup' });
		const key = propertyKeyOf(field);
		if (key) container.setAttribute('data-property-key', key);

		const list = container.createDiv({ cls: 'suggestion' });
		this.rows = this.items.map((item, i) => {
			const row = list.createDiv({ cls: 'suggestion-item' + (i === this.index ? ' is-selected' : '') });
			renderSuggestItem(item, row);
			row.addEventListener('mousedown', (e) => e.preventDefault()); // the focus stays in the field
			row.addEventListener('click', () => this.choose(i, false));
			row.addEventListener('mousemove', () => this.select(i));
			return row;
		});

		if (showHints) {
			const bar = container.createDiv({ cls: 'prompt-instructions' });
			for (const { command, purpose } of LINK_HINTS) {
				const hint = bar.createDiv({ cls: 'prompt-instruction' });
				hint.createSpan({ cls: 'prompt-instruction-command', text: command });
				hint.createSpan({ text: purpose });
			}
		}
		field.ownerDocument.body.appendChild(container);
		this.el = container;
		updateNativeSuggest(field.ownerDocument);
		this.position(field, container);
	}

	/** Under the value of the property and as wide as it; above it when there is no space below. */
	private position(field: HTMLElement, el: HTMLElement): void {
		const rect = (field.closest('.metadata-property-value') ?? field).getBoundingClientRect();
		el.setCssStyles({
			left: `${Math.max(8, rect.left)}px`,
			top: `${rect.bottom + 4}px`,
			minWidth: `${Math.max(220, Math.min(rect.width, 560))}px`,
		});
		const box = el.getBoundingClientRect();
		const above = rect.top - box.height - 4;
		if (box.height && box.bottom > field.ownerDocument.documentElement.clientHeight && above > 0) el.setCssStyles({ top: `${above}px` });
	}

	private select(i: number): void {
		if (i === this.index || !this.rows[i]) return;
		this.rows[this.index].classList.remove('is-selected');
		this.index = i;
		this.rows[i].classList.add('is-selected');
	}

	private move(delta: number): void {
		if (!this.rows.length) return;
		const next = (this.index + delta + this.rows.length) % this.rows.length;
		this.moved = true;
		this.select(next);
		this.rows[next].scrollIntoView({ block: 'nearest' });
	}

	private choose(i: number, viaTab: boolean): void {
		const item = this.items[i];
		const { field, context } = this;
		debugLog(() => `choose index=${i} type=${item?.type} tab=${viaTab}`);
		this.close();
		if (item && field) this.apply(field, item, context, viaTab);
	}

	/**
	 * Tab, as in a native property link.
	 *  - The link is selected: Tab steps into it, before "))"; for a link with an alias it selects the alias.
	 *  - The link is complete and no item was chosen with the arrows: the text does not change.
	 *  - Otherwise Tab completes the link with the chosen item, and the cursor stays inside.
	 */
	tab(): void {
		const field = this.field;
		if (!field) return;
		const sel = ensureSelection(field);
		const tokens = parseLinks(field.textContent ?? '').filter((x) => x.closed);
		if (!sel || !tokens.length) return;

		if (sel.start !== sel.end) {
			const whole = tokens.find((x) => sel.start <= x.contentFrom && sel.end >= x.contentTo);
			debugLog(() => `tab: ${whole ? 'stepped into the selected link' : 'part of the link is selected'}`);
			if (whole && whole.alias !== null) setSelectionOffsets(field, whole.aliasFrom, whole.contentTo);
			else if (whole) setCaretOffset(field, whole.contentTo);
			return;
		}

		const token = tokens.find((x) => sel.start >= x.contentFrom && sel.start <= x.contentTo);
		if (!token) return;
		const query = this.context?.query ?? '';
		const complete = !this.moved && this.items.some((item) => this.itemText(item) === query);
		if (!this.el || complete) {
			if (sel.start !== token.contentTo) setCaretOffset(field, token.contentTo);
			debugLog(() => 'tab: the link is complete, caret moved before the closing brackets');
			return;
		}
		this.choose(this.index, true);
	}

	private itemText(item: SuggestItem): string | null {
		if (item.type === 'block') return item.id ? item.insertPrefix + item.id : null;
		return item.type === 'alias-placeholder' ? null : item.insertText;
	}

	/** Keys come here before the native handlers: otherwise the hidden native suggestion would take Enter and arrows. */
	handleKey(e: KeyboardEvent): void {
		// Keys of composed input (dead key, IME) have other names, such as "Process", so they do not match below
		if (!this.el || e.isComposing) return;
		switch (e.key) {
			case 'ArrowDown':
			case 'ArrowUp':
				swallow(e);
				this.move(e.key === 'ArrowDown' ? 1 : -1);
				break;
			case 'Enter':
				swallow(e);
				this.choose(this.index, false);
				break;
			case 'Tab':
				if (e.shiftKey) return;
				swallow(e);
				this.tab();
				break;
			case 'Escape':
				swallow(e);
				this.close();
				break;
		}
	}

	private removeEl(): void {
		const doc = this.el?.ownerDocument;
		this.el?.remove();
		this.el = null;
		this.rows = [];
		if (doc) updateNativeSuggest(doc);
	}

	close(): void {
		this.token++;
		this.removeEl();
	}
}

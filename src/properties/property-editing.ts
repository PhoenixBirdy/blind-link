/** Editing of ((...)) in a property field: keys, suggestion, insertion. */
import type { App } from 'obsidian';
import { generateBlockId } from '../core/blocks';
import { parseLinks } from '../core/parser';
import type { LinkToken } from '../core/parser';
import { debugLog } from '../debug/log';
import type BlindLinkPlugin from '../main';
import type { SuggestItem } from '../suggest/types';
import { forEachWindow } from '../workspace';
import type { FrontmatterQuotes } from './frontmatter-quotes';
import { fieldOf, liveField, propertyKeyOf, singleLink, swallow } from './property-dom';
import { hasClosedLink } from './property-links';
import { PropertyPopup, propertyLinkContext } from './property-popup';
import type { PropertyLinkContext } from './property-popup';
import { ensureSelection, getSelectionOffsets, setCaretOffset, setSelectionOffsets } from './selection';

export class PropertyEditing {
	private readonly app: App;
	private readonly popup: PropertyPopup;
	/** Counts inputs: shows whether the user has typed something after an insertion. */
	private inputSeq = 0;

	constructor(
		private readonly plugin: BlindLinkPlugin,
		private readonly quotes: FrontmatterQuotes,
	) {
		this.app = plugin.app;
		this.popup = new PropertyPopup(plugin, (...args) => this.applySuggestion(...args));
	}

	/**
	 * Events are caught on the window in the capture phase: Obsidian may create the field again or stop the event,
	 * and the native suggestion must not take Enter and the arrows.
	 */
	register(): void {
		forEachWindow(this.plugin, (_doc, win) => this.registerWindow(win));
		this.plugin.register(() => this.popup.close());
	}

	private registerWindow(win: Window): void {
		const { plugin, popup } = this;

		plugin.registerDomEvent(
			win,
			'input',
			(e) => {
				this.inputSeq++;
				const field = fieldOf(e.target);
				if (!field) return;
				this.quotes.markEdited();
				debugLog(() => `input text=${JSON.stringify(field.textContent)}`);
				popup.attach(field);
				void popup.update();
			},
			true,
		);
		plugin.registerDomEvent(win, 'keydown', (e) => this.onKeyDown(e), true);
		// The list changes only when the text changes, not when the cursor moves: there is no selectionchange here.
		// Enter must not add a line break
		plugin.registerDomEvent(
			win,
			'beforeinput',
			(e) => {
				const field = fieldOf(e.target);
				if (!field || !popup.isOpenFor(field)) return;
				if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') e.preventDefault();
			},
			true,
		);
		plugin.registerDomEvent(
			win,
			'compositionend',
			(e) => {
				const field = fieldOf(e.target);
				if (!field) return;
				popup.attach(field);
				popup.scheduleUpdate();
			},
			true,
		);
		plugin.registerDomEvent(
			win,
			'focusin',
			(e) => {
				// Marked at once, so that the native suggestion does not flash
				const field = fieldOf(e.target);
				if (field?.textContent?.includes('((')) field.classList.add('blind-link-field');
			},
			true,
		);
		plugin.registerDomEvent(
			win,
			'focusout',
			(e) => {
				if (!fieldOf(e.target)) return;
				popup.scheduleBlurClose();
				this.quotes.markEdited();
				this.quotes.schedule(this.app.workspace.getActiveFile());
			},
			true,
		);
	}

	private onKeyDown(e: KeyboardEvent): void {
		const field = fieldOf(e.target);
		if (!field) return;
		const { popup } = this;
		debugLog(() => `keydown key=${JSON.stringify(e.key)} popup=${popup.isOpenFor(field)} prevented=${e.defaultPrevented}`);
		if (this.handleLinkKey(field, e)) {
			popup.attach(field);
			return;
		}
		if (popup.isOpenFor(field)) {
			popup.handleKey(e);
			return;
		}
		// Tab in a field with a link never leaves the field, even without a suggestion
		if (e.key === 'Tab' && !e.shiftKey && !e.isComposing && hasClosedLink(field.textContent ?? '')) {
			swallow(e);
			popup.attach(field);
			popup.tab();
		}
	}

	/**
	 * Keys # ^ | while a link is edited.
	 *  - The link is selected, or the cursor is at its edge: the character is added to the link instead of replacing it.
	 *  - ^ inside a link: the native field cancels this key, so it is inserted here.
	 * ^ right after a file name becomes #^, as in the native field.
	 */
	private handleLinkKey(field: HTMLElement, e: KeyboardEvent): boolean {
		if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return false;
		if (e.key !== '#' && e.key !== '^' && e.key !== '|') return false;
		const text = field.textContent ?? '';
		const sel = ensureSelection(field);
		if (!sel) return false;

		const tokens = parseLinks(text);
		let token: LinkToken | undefined;
		let caret: number;
		if (sel.start !== sel.end) {
			token = tokens.find((x) => sel.start <= x.contentFrom && sel.end >= x.contentTo);
			if (!token) return false;
			caret = token.contentTo;
		} else {
			const single = singleLink(text);
			if (single && (sel.start <= single.from || sel.start >= single.to)) {
				token = single;
				caret = single.contentTo;
			} else if (e.key === '^') {
				token = tokens.find((x) => sel.start >= x.contentFrom && sel.start <= x.contentTo);
				if (!token) return false;
				caret = sel.start;
			} else {
				return false;
			}
		}
		const before = text.slice(token.contentFrom, caret);
		const insert = e.key === '^' && !before.includes('#') && !before.includes('^') ? '#^' : e.key;

		swallow(e);
		if (sel.start !== sel.end || sel.start !== caret) setCaretOffset(field, caret);
		this.insertText(field, insert);
		debugLog(() => `link key ${e.key}: inserted ${insert}, text=${JSON.stringify(field.textContent)}`);
		return true;
	}

	private insertText(field: HTMLElement, insert: string): void {
		// execCommand keeps undo and fires "input"; there is no other API for contenteditable that does it
		if (field.ownerDocument.execCommand('insertText', false, insert)) return;
		const text = field.textContent ?? '';
		const pos = getSelectionOffsets(field)?.start ?? text.length;
		field.textContent = text.slice(0, pos) + insert + text.slice(pos);
		setCaretOffset(field, pos + insert.length);
		field.dispatchEvent(new Event('input', { bubbles: true }));
	}

	private applySuggestion(
		field: HTMLElement,
		item: SuggestItem,
		savedContext: PropertyLinkContext | null,
		viaTab: boolean,
	): void {
		if (item.type === 'alias-placeholder') return;
		const text = field.textContent ?? '';
		// Enter or Tab could reset the selection, so the context of the shown list is used while the text is the same
		const context = savedContext?.text === text ? savedContext : propertyLinkContext(field);
		if (!context) return;

		let insertText: string;
		if (item.type === 'block') {
			const id = item.id ?? generateBlockId(item.taken);
			insertText = item.insertPrefix + id;
			if (!item.id) void this.plugin.suggest.writeBlockIdToFile(item, id);
		} else {
			insertText = item.insertText;
		}

		const end = context.caret + (text.startsWith('))', context.caret) ? 2 : 0);
		const newText = text.slice(0, context.start) + insertText + '))' + text.slice(end);
		const contentEnd = context.start + insertText.length;
		debugLog(() => `apply old=${JSON.stringify(text)} new=${JSON.stringify(newText)} tab=${viaTab}`);

		const apply = (target: HTMLElement) => {
			target.textContent = newText;
			if (!viaTab) setCaretOffset(target, contentEnd + 2);
			else if (item.type === 'alias') {
				setSelectionOffsets(target, context.start + insertText.indexOf('|') + 1, contentEnd);
			} else setCaretOffset(target, contentEnd);
			target.dispatchEvent(new Event('input', { bubbles: true }));
		};
		apply(field);

		const key = propertyKeyOf(field);
		if (!viaTab) {
			// Enter completes the link and ends the editing: the value is saved when the field loses the focus
			window.setTimeout(() => {
				if (this.plugin.unloaded) return;
				const current = liveField(field, key);
				if (current?.textContent === newText && current.contains(current.ownerDocument.activeElement)) current.blur();
			}, 260);
		}
		if (newText === text) return;

		// The native suggestion closes on Enter/Tab and may restore the old value: then insert again
		const seq = this.inputSeq;
		for (const ms of [60, 200]) {
			window.setTimeout(() => {
				if (this.plugin.unloaded || this.inputSeq !== seq) return; // the user is typing already
				const current = liveField(field, key);
				if (current?.textContent !== text) return;
				debugLog(() => `retry after ${ms}ms: the value was reverted`);
				apply(current);
			}, ms);
		}
	}
}

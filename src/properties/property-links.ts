/** Shows ((File)) in the Properties block as an active link, like native [[File]]. */
import { setIcon } from 'obsidian';
import type { App } from 'obsidian';
import { linkDisplayText, parseLinks } from '../core/parser';
import type { LinkToken } from '../core/parser';
import { resolveBlindTargetAny } from '../core/resolver';
import type BlindLinkPlugin from '../main';
import { allDocuments, forEachWindow, getSourcePathFor } from '../workspace';
import { FIELD, singleLink, updateNativeSuggest } from './property-dom';
import { selectFieldText, setCaretOffset } from './selection';

const LINK = ':scope > .blind-metadata-link';
/** The native field is hidden while the link is shown instead of it. */
const HIDDEN = 'blind-field-hidden';

export class PropertyLinks {
	private readonly app: App;
	private scheduled = false;
	/** Value elements that already have the "click next to the link" handler. */
	private readonly bound = new WeakSet<HTMLElement>();

	constructor(private readonly plugin: BlindLinkPlugin) {
		this.app = plugin.app;
	}

	register(): void {
		const observer = new MutationObserver((records) => {
			if (records.some((record) => this.isPropertyChange(record))) this.schedule();
		});
		this.plugin.register(() => {
			observer.disconnect();
			this.cleanup();
		});

		forEachWindow(this.plugin, (doc) => {
			observer.observe(doc.body, { childList: true, subtree: true });
			this.plugin.registerDomEvent(doc, 'focusout', (e) => {
				if ((e.target as Element | null)?.closest?.(FIELD)) this.schedule();
			});
		});
		this.app.workspace.onLayoutReady(() => this.schedule());
	}

	private isPropertyChange(record: MutationRecord): boolean {
		const target = record.target.nodeType === Node.ELEMENT_NODE ? (record.target as Element) : record.target.parentElement;
		if (target?.closest('.metadata-container')) return true;
		return Array.from(record.addedNodes).some((node) => {
			if (node.nodeType !== Node.ELEMENT_NODE) return false;
			const el = node as Element;
			return el.matches('.metadata-container') || !!el.querySelector('.metadata-container');
		});
	}

	private schedule(): void {
		if (this.scheduled) return;
		this.scheduled = true;
		window.requestAnimationFrame(() => {
			this.scheduled = false;
			if (!this.plugin.unloaded) this.scan();
		});
	}

	private findAll(selector: string): HTMLElement[] {
		return allDocuments(this.app).flatMap((doc) => Array.from(doc.querySelectorAll<HTMLElement>(selector)));
	}

	scan(): void {
		this.findAll(`.metadata-property-value ${FIELD}`).forEach((field) => this.update(field));
	}

	private update(field: HTMLElement): void {
		const valueEl = field.parentElement;
		if (!valueEl) return;
		const existing = valueEl.querySelector<HTMLElement>(LINK);

		// While the field is edited, and for any other value, the raw text is shown
		const editing = field.contains(field.ownerDocument.activeElement);
		const text = (field.textContent ?? '').trim();
		const token = !editing && text.startsWith('((') ? singleLink(text) : null;
		if (!token) {
			existing?.remove();
			field.classList.remove(HIDDEN);
			return;
		}

		// The target keeps #heading or #^block: Obsidian goes there and highlights it
		const display = token.alias || linkDisplayText(token);
		const unresolved = !resolveBlindTargetAny(this.app, token.target, [getSourcePathFor(this.app, valueEl), '']);
		field.classList.add(HIDDEN);

		if (existing?.dataset.blindTarget === token.target && existing.dataset.blindDisplay === display) {
			existing.querySelector('.metadata-link-inner')?.classList.toggle('is-unresolved', unresolved);
			return;
		}
		existing?.remove();
		valueEl.insertBefore(this.buildLink(token, display, unresolved, valueEl), field);
		this.bindEditOnClick(valueEl);
	}

	private buildLink(token: LinkToken, display: string, unresolved: boolean, valueEl: HTMLElement): HTMLElement {
		const wrap = createDiv({ cls: 'metadata-link blind-metadata-link' });
		wrap.dataset.blindTarget = token.target;
		wrap.dataset.blindDisplay = display;

		const inner = wrap.createDiv({
			cls: 'metadata-link-inner internal-link',
			text: display,
			attr: { 'data-href': token.target },
		});
		inner.classList.toggle('is-unresolved', unresolved);
		inner.addEventListener('click', (e) => {
			e.preventDefault();
			e.stopPropagation();
			const sourcePath = getSourcePathFor(this.app, wrap);
			void this.app.workspace.openLinkText(token.target, sourcePath, e.ctrlKey || e.metaKey);
		});
		// In Live Preview the editor could redraw the properties before the click
		inner.addEventListener('mousedown', (e) => e.stopPropagation());

		const flair = wrap.createDiv({ cls: 'metadata-link-flair' });
		setIcon(flair, 'lucide-pencil');
		flair.addEventListener('click', (e) => {
			e.preventDefault();
			e.stopPropagation();
			this.enterEdit(valueEl);
		});
		return wrap;
	}

	/**
	 * A press on the pencil or on the free space next to the link starts editing.
	 * It is mousedown in the capture phase, because in Live Preview the click would come too late.
	 */
	private bindEditOnClick(valueEl: HTMLElement): void {
		if (this.bound.has(valueEl)) return;
		this.bound.add(valueEl);
		valueEl.addEventListener(
			'mousedown',
			(e) => {
				if (this.plugin.unloaded || !valueEl.querySelector(LINK)) return;
				if ((e.target as Element | null)?.closest?.('.metadata-link-inner')) return;
				e.preventDefault();
				e.stopPropagation();
				this.enterEdit(valueEl);
			},
			true,
		);
	}

	/** Shows the raw text. A link is selected as a whole, as in the native field; other text gets the cursor at the end. */
	private enterEdit(valueEl: HTMLElement): void {
		valueEl.querySelector(LINK)?.remove();
		const field = valueEl.querySelector<HTMLElement>(`:scope > ${FIELD}`);
		if (!field) return;
		field.classList.remove(HIDDEN);
		field.classList.add('blind-link-field');
		field.focus();

		const text = field.textContent ?? '';
		if (singleLink(text)) selectFieldText(field);
		else setCaretOffset(field, text.length);
		// The suggestion is built on "input"
		field.dispatchEvent(new Event('input', { bubbles: true }));
	}

	private cleanup(): void {
		this.findAll('.blind-link-field').forEach((field) => field.classList.remove('blind-link-field'));
		this.findAll(`.${HIDDEN}`).forEach((field) => field.classList.remove(HIDDEN));
		this.findAll('.blind-metadata-link').forEach((link) => link.remove());
		allDocuments(this.app).forEach(updateNativeSuggest);
	}
}

/** True when the text has at least one closed link. */
export function hasClosedLink(text: string): boolean {
	return text.includes('((') && parseLinks(text).some((token) => token.closed);
}

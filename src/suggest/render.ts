import { setIcon } from 'obsidian';
import type { SearchMatches } from 'obsidian';
import { t } from '../i18n';
import type { SuggestItem } from './types';

/** Highlights the matched parts, as the native suggestion does. */
function renderMatches(el: HTMLElement, text: string, matches: SearchMatches): void {
	const ranges = matches.slice().sort((a, b) => a[0] - b[0]);
	let pos = 0;
	for (const range of ranges) {
		const from = Math.max(range[0], pos);
		const to = Math.min(range[1], text.length);
		if (to <= from) continue;
		if (from > pos) el.appendText(text.slice(pos, from));
		el.createSpan({ cls: 'suggestion-highlight', text: text.slice(from, to) });
		pos = to;
	}
	if (pos < text.length) el.appendText(text.slice(pos));
}

export function renderSuggestItem(item: SuggestItem, el: HTMLElement): void {
	el.classList.add('mod-complex');
	const content = el.createDiv({ cls: 'suggestion-content' });
	switch (item.type) {
		case 'file': {
			const title = content.createDiv({ cls: 'suggestion-title' });
			renderMatches(title, item.label, item.matches);
			// The path row and the right part are always there, empty for a file in the vault root
			content.createDiv({ cls: 'suggestion-note', text: item.folder });
			el.createDiv({ cls: 'suggestion-aux' });
			return;
		}
		case 'heading': {
			content.createDiv({ cls: 'suggestion-title', text: item.label });
			const aux = el.createDiv({ cls: 'suggestion-aux' });
			aux.createDiv({ cls: 'suggestion-flair blind-heading-level', text: `H${item.level || 1}` });
			return;
		}
		case 'block': {
			const shown = item.lines.length ? item.lines.slice(0, 8) : [t('suggest.emptyBlock')];
			for (const line of shown) content.createDiv({ cls: 'suggestion-title blind-block-line', text: line });
			if (item.lines.length > 8) content.createDiv({ cls: 'suggestion-note', text: '…' });
			if (item.id) content.createDiv({ cls: 'suggestion-note', text: item.id });
			return;
		}
		case 'alias':
		case 'alias-placeholder': {
			if (item.type === 'alias-placeholder') el.classList.add('blind-suggest-placeholder');
			const title = content.createDiv({ cls: 'suggestion-title', text: item.label });
			if (item.type === 'alias' && item.kind === 'typed') title.classList.add('blind-suggest-typed');
			content.createDiv({ cls: 'suggestion-note', text: item.note });
			const aux = el.createDiv({ cls: 'suggestion-aux' });
			setIcon(aux.createDiv({ cls: 'suggestion-flair' }), 'lucide-corner-up-right');
		}
	}
}

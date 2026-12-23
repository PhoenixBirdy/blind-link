/** Turns ((...)) and !((...)) into links and embeds in rendered Markdown, without touching other elements. */
import type { App } from 'obsidian';
import { linkDisplayText, parseLinks } from '../core/parser';
import type { LinkToken } from '../core/parser';
import { resolveBlindTargetAny } from '../core/resolver';
import { buildEmbedContainer } from '../embeds/embed-renderer';
import type { EmbedContext, EmbedRenderer } from '../embeds/embed-renderer';
import { collectTextRuns, textOwner } from './text-runs';

export class ReadingMode {
	/** onLinkCreated: the status of links is checked again once they are in the document. */
	constructor(
		private readonly app: App,
		private readonly embeds: EmbedRenderer,
		private readonly onLinkCreated: () => void,
	) {}

	process(element: HTMLElement, ctx: EmbedContext): void {
		// Tables that are edited in Live Preview are left alone
		if (element.closest('.cm-table-widget')) return;
		for (const run of collectTextRuns(element)) this.processRun(element, run, ctx);
	}

	private processRun(element: HTMLElement, nodes: Text[], ctx: EmbedContext): void {
		const items: { node: Text; start: number; end: number }[] = [];
		let text = '';
		for (const node of nodes) {
			if (!node.data) continue;
			items.push({ node, start: text.length, end: text.length + node.data.length });
			text += node.data;
		}
		if (!text.includes('((')) return;

		// From the end to the start: changes at the end do not move the offsets before them
		const tokens = parseLinks(text).filter((token) => token.closed && token.target !== '');
		for (const token of tokens.reverse()) {
			const first = items.findIndex((it) => token.from >= it.start && token.from < it.end);
			const last = items.findIndex((it) => token.to > it.start && token.to <= it.end);
			if (first === -1 || last === -1) continue;

			// A link made of several nodes is fine only if all of them belong to one element,
			// for example ((#Heading)) that Obsidian split with a tag
			const owner = textOwner(items[first].node);
			if (!items.slice(first, last + 1).every((it) => textOwner(it.node) === owner)) continue;

			const replacement = token.embed ? buildEmbedContainer() : this.buildLink(token, ctx);
			const range = element.ownerDocument.createRange();
			range.setStart(items[first].node, token.from - items[first].start);
			range.setEnd(items[last].node, token.to - items[last].start);
			range.deleteContents();
			range.insertNode(replacement);
			if (token.embed) this.embeds.setup(replacement, token, ctx);
		}
	}

	private buildLink(token: LinkToken, ctx: EmbedContext): HTMLElement {
		const href = token.target;
		const a = createEl('a', {
			cls: 'internal-link blind-link',
			// An empty alias ((File|)) makes the link invisible, as with native links
			text: token.alias ?? linkDisplayText(token),
			attr: { 'data-href': href },
		});
		a.dataset.blindSource = ctx.sourcePath || '';
		const activePath = this.app.workspace.getActiveFile()?.path;
		if (!resolveBlindTargetAny(this.app, href, [ctx.sourcePath, activePath, ''])) a.classList.add('is-unresolved');
		this.onLinkCreated();

		a.addEventListener('click', (e) => {
			e.preventDefault();
			void this.app.workspace.openLinkText(href, ctx.sourcePath, e.ctrlKey || e.metaKey);
		});
		a.addEventListener('mouseover', (e) => {
			this.app.workspace.trigger('hover-link', {
				event: e,
				source: 'preview',
				hoverParent: a.parentElement ?? a,
				targetEl: a,
				linktext: href,
				sourcePath: ctx.sourcePath,
			});
		});
		return a;
	}
}

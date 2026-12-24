/** Draws the content of !((...)). */
import { MarkdownRenderChild, MarkdownRenderer, setIcon } from 'obsidian';
import type { App, EmbedComponent, TFile } from 'obsidian';
import { embedKindOf } from '../core/embed-kinds';
import type { LinkToken } from '../core/parser';
import { resolveBlindTarget } from '../core/resolver';
import { markNativeLinks } from '../reading/link-status';
import { applyFolding } from './folding';
import { keepPdfScrollable } from './pdf-size';

const CONTAINER = '.blind-embed-native-container';
const MAX_DEPTH = 12;

export interface EmbedContext {
	sourcePath: string;
	addChild(child: MarkdownRenderChild): void;
}

export function buildEmbedContainer(): HTMLElement {
	return createSpan({ cls: 'blind-embed-native-container' });
}

export class EmbedRenderer {
	private unloaded = false;

	constructor(private readonly app: App) {}

	unload(): void {
		this.unloaded = true;
	}

	setup(wrapper: HTMLElement, token: LinkToken, ctx: EmbedContext): void {
		const href = token.target;
		const file = resolveBlindTarget(this.app, href, ctx.sourcePath);
		const kind = embedKindOf(file, token.path);
		wrapper.dataset.blindKind = kind;
		wrapper.classList.add('blind-embed-kind-' + kind);
		// The paragraph around a note embed has its own margins in styles.css
		if (kind === 'md' && wrapper.parentElement?.matches('p')) wrapper.parentElement.classList.add('blind-embed-parent');

		// Protection from recursion: what is already open above, or is the note itself, is not opened again
		const { chain, root } = this.getChain(wrapper.parentElement, ctx.sourcePath);
		wrapper.dataset.blindRoot = root;
		if (file) {
			wrapper.dataset.blindKey = `${file.path}#${(token.sub ?? '').toLowerCase()}`;
			wrapper.dataset.blindTitle = token.path
				? (token.path.split('/').pop() ?? '') + (token.sub ? ' > ' + token.sub : '')
				: (token.sub ?? '');
			if (chain.includes(wrapper.dataset.blindKey) || chain.length > MAX_DEPTH) {
				this.block(wrapper);
				return;
			}
		}

		// Obsidian unloads the child when the block is removed from the document
		const child = new MarkdownRenderChild(wrapper);
		ctx.addChild(child);

		let scheduled = false;
		const observer = new MutationObserver(() => {
			if (scheduled) return;
			scheduled = true;
			window.requestAnimationFrame(() => {
				scheduled = false;
				if (kind === 'pdf') keepPdfScrollable(wrapper, token);
				else this.enhance(wrapper, href, ctx);
			});
		});
		observer.observe(wrapper, { childList: true, subtree: true });
		child.register(() => observer.disconnect());

		// The embed may be put into its parent later than it was created: check for recursion again
		const timers = [300, 1200].map((ms) => window.setTimeout(() => this.guard(wrapper), ms));
		child.register(() => timers.forEach((id) => window.clearTimeout(id)));

		// MarkdownRenderer does not load PDF files; every other kind is drawn by the native path
		if (file && kind === 'pdf') this.renderPdf(wrapper, file, token, ctx, child);
		else void this.renderMarkdown(wrapper, token, ctx, child);
	}

	private async renderMarkdown(
		wrapper: HTMLElement,
		token: LinkToken,
		ctx: EmbedContext,
		child: MarkdownRenderChild,
	): Promise<void> {
		// The alias and the size (|300, |100x200) are passed to the native embed as they are
		const link = token.alias !== null ? `${token.target}|${token.alias}` : token.target;
		try {
			await MarkdownRenderer.render(this.app, `![[${link}]]`, wrapper, ctx.sourcePath, child);
			this.enhance(wrapper, token.target, ctx);
		} catch (e) {
			console.error('Blind Link: could not render the embed', token.target, e);
		}
	}

	/**
	 * PDF through the embed registry, as Obsidian does it itself.
	 * It is created only when the container is in the document, because the PDF viewer needs real sizes.
	 */
	private renderPdf(
		wrapper: HTMLElement,
		file: TFile,
		token: LinkToken,
		ctx: EmbedContext,
		child: MarkdownRenderChild,
	): void {
		const span = wrapper.createSpan({ cls: 'internal-embed is-loaded pdf-embed', attr: { src: token.target } });
		if (token.alias !== null) {
			span.setAttribute('alt', token.alias);
			const size = /^(\d+)(?:x(\d+))?$/.exec(token.alias);
			if (size) {
				span.setAttribute('width', size[1]);
				if (size[2]) span.setAttribute('height', size[2]);
			}
		}

		let cancelled = false;
		child.register(() => {
			cancelled = true;
		});
		const fallback = (reason: unknown) => {
			console.warn('Blind Link: embed registry failed, using MarkdownRenderer', token.target, reason);
			span.remove();
			void this.renderMarkdown(wrapper, token, ctx, child);
		};

		let frames = 0;
		const start = () => {
			if (cancelled || this.unloaded) return;
			if (!wrapper.isConnected && frames++ < 120) {
				window.requestAnimationFrame(start);
				return;
			}
			let embed: EmbedComponent | null;
			try {
				const create = this.app.embedRegistry?.getEmbedCreator?.(file);
				if (!create) {
					fallback('no embed creator for .' + file.extension);
					return;
				}
				embed = create(
					{
						app: this.app,
						containerEl: span,
						linktext: token.target,
						sourcePath: ctx.sourcePath,
						depth: 1,
						displayMode: true,
						showInline: false,
						state: {},
					},
					file,
					token.sub ? '#' + token.sub : '',
				);
			} catch (e) {
				fallback(e);
				return;
			}
			if (!embed) {
				fallback('the registry returned nothing');
				return;
			}
			child.addChild(embed);
			void this.loadEmbed(embed, token.target);
		};
		start();
	}

	private async loadEmbed(embed: EmbedComponent, target: string): Promise<void> {
		try {
			await embed.loadFile?.();
		} catch (e) {
			console.error('Blind Link: could not load the embed', target, e);
		}
	}

	/** Embeds that are open above this one, plus the note where it all started. */
	private getChain(startEl: Element | null, fallbackRoot: string): { chain: string[]; root: string } {
		const chain: string[] = [];
		let root = fallbackRoot;
		let el = startEl?.closest<HTMLElement>(CONTAINER) ?? null;
		while (el) {
			if (el.dataset.blindKey) chain.push(el.dataset.blindKey);
			if (el.dataset.blindRoot) root = el.dataset.blindRoot;
			el = el.parentElement?.closest<HTMLElement>(CONTAINER) ?? null;
		}
		chain.push(`${root}#`);
		return { chain, root };
	}

	/** true if the embed is a part of a cycle; then it is replaced with an empty one that has only a title. */
	private guard(wrapper: HTMLElement): boolean {
		if (wrapper.dataset.blindBlocked) return true;
		const key = wrapper.dataset.blindKey;
		if (!key) return false;
		const { chain } = this.getChain(wrapper.parentElement, wrapper.dataset.blindRoot ?? '');
		if (!chain.includes(key) && chain.length <= MAX_DEPTH) return false;
		this.block(wrapper);
		return true;
	}

	private block(wrapper: HTMLElement): void {
		wrapper.dataset.blindBlocked = '1';
		wrapper.empty();
		const embed = wrapper.createDiv({ cls: 'markdown-embed blind-embed-blocked' });
		embed.createDiv({ cls: 'markdown-embed-title', text: wrapper.dataset.blindTitle ?? '' });
		embed.createDiv({ cls: 'markdown-embed-content' });
	}

	/** Safe to call many times: adds the link icon, click handlers and fold arrows once. */
	private enhance(wrapper: HTMLElement, href: string, ctx: EmbedContext): void {
		if (this.guard(wrapper)) return;
		const embedEl = wrapper.querySelector<HTMLElement>('.markdown-embed');
		if (!embedEl) return;

		markNativeLinks(this.app, wrapper, ctx.sourcePath);

		const bindOpen = (el: HTMLElement | null) => {
			if (!el || el.dataset.blindBound) return;
			el.dataset.blindBound = '1';
			el.addEventListener('click', (e) => {
				e.preventDefault();
				e.stopPropagation();
				void this.app.workspace.openLinkText(href, ctx.sourcePath, e.ctrlKey || e.metaKey);
			});
		};

		let linkEl = embedEl.querySelector<HTMLElement>('.markdown-embed-link');
		if (!linkEl) {
			linkEl = embedEl.createEl('a', {
				cls: 'markdown-embed-link',
				attr: { 'aria-label': 'Open link', 'data-href': href },
			});
			setIcon(linkEl, 'link');
		}
		bindOpen(linkEl);
		bindOpen(embedEl.querySelector<HTMLElement>('.markdown-embed-title'));

		applyFolding(embedEl);
	}
}

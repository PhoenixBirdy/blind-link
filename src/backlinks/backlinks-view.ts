import { ItemView } from 'obsidian';
import type { TFile, WorkspaceLeaf } from 'obsidian';
import type { BlindLinkMatch } from '../core/backlinks';
import { t } from '../i18n';
import type { Backlinks } from './backlinks';

export const BACKLINKS_VIEW = 'blind-backlinks';
export const BACKLINKS_ICON = 'lucide-corner-up-left';

/** Characters shown on each side of a link. */
const CONTEXT_LENGTH = 60;

/** Panel "Blind backlinks": which notes have ((...)) or !((...)) to the active note. */
export class BlindBacklinksView extends ItemView {
	private timer = 0;

	constructor(
		leaf: WorkspaceLeaf,
		private readonly backlinks: Backlinks,
	) {
		super(leaf);
	}

	getViewType(): string {
		return BACKLINKS_VIEW;
	}

	getDisplayText(): string {
		return t('bl.title');
	}

	getIcon(): string {
		return BACKLINKS_ICON;
	}

	async onOpen(): Promise<void> {
		this.contentEl.classList.add('blind-backlinks');
		await this.backlinks.ensureIndex();
		this.render();
	}

	async onClose(): Promise<void> {
		window.clearTimeout(this.timer);
	}

	scheduleRender(): void {
		window.clearTimeout(this.timer);
		this.timer = window.setTimeout(() => this.render(), 200);
	}

	private render(): void {
		const el = this.contentEl;
		el.empty();
		const file = this.app.workspace.getActiveFile();
		if (!file) {
			el.createDiv({ cls: 'blind-backlinks-empty', text: t('bl.noFile') });
			return;
		}
		const groups = this.backlinks.linksTo(file);
		const total = groups.reduce((n, group) => n + group.matches.length, 0);
		el.createDiv({ cls: 'blind-backlinks-header', text: total ? t('bl.count', { n: total }) : t('bl.none') });

		for (const group of groups) {
			const item = el.createDiv({ cls: 'tree-item search-result' });
			const title = item.createDiv({ cls: 'tree-item-self search-result-file-title is-clickable' });
			title.createDiv({ cls: 'tree-item-inner', text: group.file.basename });
			title
				.createDiv({ cls: 'tree-item-flair-outer' })
				.createDiv({ cls: 'tree-item-flair', text: String(group.matches.length) });
			title.addEventListener('click', (e) => void this.openAt(group.file, null, e));

			const list = item.createDiv({ cls: 'search-result-file-matches' });
			for (const match of group.matches) this.renderMatch(list, group.file, match);
		}
	}

	private renderMatch(list: HTMLElement, file: TFile, match: BlindLinkMatch): void {
		const { lineText, from, to } = match;
		const start = Math.max(0, from - CONTEXT_LENGTH);
		const end = Math.min(lineText.length, to + CONTEXT_LENGTH);
		const row = list.createDiv({ cls: 'search-result-file-match' });
		row.appendText((start > 0 ? '…' : '') + lineText.slice(start, from));
		row.createSpan({ cls: 'search-result-file-matched-text', text: lineText.slice(from, to) });
		row.appendText(lineText.slice(to, end) + (end < lineText.length ? '…' : ''));
		row.addEventListener('click', (e) => void this.openAt(file, match.line, e));
	}

	/** Ctrl/Cmd opens a new tab. With a line number the note is scrolled to it. */
	private async openAt(file: TFile, line: number | null, evt: MouseEvent): Promise<void> {
		const leaf = this.app.workspace.getLeaf(evt.ctrlKey || evt.metaKey);
		await leaf.openFile(file, line === null ? {} : { eState: { line } });
	}
}

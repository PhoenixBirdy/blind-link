/** Suggestions while typing ((...)) in the editor; the same lists are used for properties. */
import { EditorSuggest, Notice, parseFrontMatterAliases, prepareFuzzySearch } from 'obsidian';
import type { App, Editor, EditorPosition, EditorSuggestTriggerInfo, SearchMatches, TFile } from 'obsidian';
import { SAME_LINE_BLOCK_KINDS, extractBlocks, generateBlockId, insertBlockId } from '../core/blocks';
import { findUnescapedPipe } from '../core/parser';
import { t } from '../i18n';
import { renderSuggestItem } from './render';
import { LINK_HINTS, isFileModeQuery } from './types';
import type { AliasItem, BlockItem, FileItem, HeadingItem, SuggestItem, SuggestQuery } from './types';

/** Obsidian replaces characters that would break a link with spaces. */
function sanitizeHeadingForLink(heading: string): string {
	return heading
		.replace(/[#|^:%[\]]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

export class BlindLinkSuggest extends EditorSuggest<SuggestItem> {
	private hintsShown: boolean | null = null;

	constructor(app: App) {
		super(app);
		// The built-in suggestion does not handle Tab itself
		this.scope.register([], 'Tab', (evt) => this.onTab(evt));
	}

	/** false: Tab is handled here. true: let the editor handle it (indent). */
	private onTab(evt: KeyboardEvent): boolean {
		const list = this.suggestions;
		if (!this.context || !list) return true;
		const item = (list.values ?? [])[list.selectedItem ?? 0];
		if (!item) return true;
		this.selectSuggestion(item, evt);
		return false;
	}

	onTrigger(cursor: EditorPosition, editor: Editor): EditorSuggestTriggerInfo | null {
		// Selected text (for example an alias after Tab) does not open the suggestion
		if (editor.somethingSelected()) return null;
		const before = editor.getLine(cursor.line).substring(0, cursor.ch);
		const match = /(!?\(\()([^)]*)$/.exec(before);
		if (!match) return null;
		const query = match[2];
		return { start: { line: cursor.line, ch: cursor.ch - query.length }, end: cursor, query };
	}

	private setHints(show: boolean): void {
		if (this.hintsShown === show) return;
		this.hintsShown = show;
		this.setInstructions(show ? LINK_HINTS : []);
	}

	getSuggestions(context: SuggestQuery): SuggestItem[] | Promise<SuggestItem[]> {
		const query = context.query;
		this.setHints(isFileModeQuery(query));

		const pipe = findUnescapedPipe(query);
		if (pipe !== -1) return this.getAliasSuggestions(query, pipe, context);

		// ((^ : blocks of the current note
		if (query.startsWith('^')) return this.getBlockSuggestions(context, context.file, '', query.slice(1));

		const sourcePath = context.file?.path ?? '';

		// ((File^ is the same as ((File#^
		const caret = query.indexOf('^');
		if (caret > 0 && !query.includes('#')) {
			const file = this.app.metadataCache.getFirstLinkpathDest(query.slice(0, caret).trim(), sourcePath);
			if (!file) return [];
			return this.getBlockSuggestions(context, file, file.basename, query.slice(caret + 1));
		}

		const hash = query.indexOf('#');
		if (hash === -1) return this.getFileSuggestions(context, query);

		// ((#...)) works inside the current note
		const filePath = query.slice(0, hash).trim();
		const subQuery = query.slice(hash + 1);
		const file = filePath === '' ? context.file : this.app.metadataCache.getFirstLinkpathDest(filePath, sourcePath);
		if (!file) return [];
		const prefix = filePath === '' ? '' : file.basename;
		if (subQuery.startsWith('^')) return this.getBlockSuggestions(context, file, prefix, subQuery.slice(1));
		return this.getHeadingSuggestions(file, prefix, subQuery);
	}

	private getHeadingSuggestions(file: TFile, prefix: string, filterText: string): HeadingItem[] {
		const lower = filterText.toLowerCase();
		const items: HeadingItem[] = [];
		for (const h of this.app.metadataCache.getFileCache(file)?.headings ?? []) {
			// A block id after the heading ("title ^abc123") is not a part of its name
			const title = h.heading.replace(/\s*\^[A-Za-z0-9-]+\s*$/, '');
			if (!title.toLowerCase().includes(lower)) continue;
			const insertText = `${prefix}#${sanitizeHeadingForLink(title)}`;
			items.push({ type: 'heading', label: title, level: h.level, file, insertText });
		}
		return items;
	}

	/** Fuzzy search by file name; without a query, recently changed files. */
	private getFileSuggestions(context: SuggestQuery, query: string): FileItem[] {
		const files = this.app.vault.getFiles();
		const sourcePath = context.file?.path ?? '';
		const q = query.trim();
		const nameOf = (f: TFile) => (!f.extension || f.extension === 'md' ? f.basename : f.name);
		const make = (f: TFile, matches: SearchMatches): FileItem => ({
			type: 'file',
			label: nameOf(f),
			file: f,
			insertText: this.app.metadataCache.fileToLinktext(f, sourcePath, true) || nameOf(f),
			matches,
			folder: f.path.slice(0, f.path.lastIndexOf('/') + 1),
		});

		if (!q) {
			return files
				.slice()
				.sort((a, b) => b.stat.mtime - a.stat.mtime)
				.slice(0, 50)
				.map((f) => make(f, []));
		}

		const search = prepareFuzzySearch(q);
		const scored: { file: TFile; score: number; matches: SearchMatches }[] = [];
		for (const file of files) {
			const res = search(nameOf(file));
			if (res) scored.push({ file, score: res.score, matches: res.matches });
		}
		scored.sort((a, b) => b.score - a.score);
		return scored.slice(0, 50).map((x) => make(x.file, x.matches));
	}

	/** All blocks of the file; a block without an id gets one when it is chosen. */
	private async getBlockSuggestions(
		context: SuggestQuery,
		file: TFile | null,
		prefix: string,
		filterText: string,
	): Promise<BlockItem[]> {
		if (!file) return [];
		const cache = this.app.metadataCache.getFileCache(file);
		if (!cache) return [];

		const editor = context.file && file.path === context.file.path ? context.editor : null;
		let content: string;
		try {
			content = editor ? editor.getValue() : await this.app.vault.cachedRead(file);
		} catch {
			return [];
		}

		const taken = new Set(Object.keys(cache.blocks ?? {}).map((k) => k.toLowerCase()));
		for (const m of content.matchAll(/\^([A-Za-z0-9-]+)\s*$/gm)) taken.add(m[1].toLowerCase());

		const lower = filterText.trim().toLowerCase();
		const items: BlockItem[] = [];
		for (const block of extractBlocks(cache, content)) {
			if (lower && !block.text.toLowerCase().includes(lower) && !block.id?.toLowerCase().includes(lower)) continue;
			items.push({ type: 'block', ...block, file, isCurrent: !!editor, taken, insertPrefix: `${prefix}#^` });
			if (items.length >= 200) break;
		}
		return items;
	}

	/** "File|...": variants of the display text. */
	private getAliasSuggestions(query: string, pipe: number, context: SuggestQuery): SuggestItem[] {
		const target = query.slice(0, pipe).trim();
		const rest = query.slice(pipe + 1);
		const aliasQuery = rest.trim();

		const hash = target.indexOf('#');
		const filePart = (hash === -1 ? target : target.slice(0, hash)).trim();
		const file =
			filePart === ''
				? context.file
				: this.app.metadataCache.getFirstLinkpathDest(filePart, context.file?.path ?? '');

		const frontmatter = file ? this.app.metadataCache.getFileCache(file)?.frontmatter : null;
		const aliases = parseFrontMatterAliases(frontmatter ?? null) ?? [];
		const note = file ? file.basename : target;
		const make = (label: string, kind: AliasItem['kind']): AliasItem => ({
			type: 'alias',
			kind,
			label,
			note,
			insertText: `${target}|${label}`,
		});

		if (aliasQuery === '') {
			if (!aliases.length) return [{ type: 'alias-placeholder', label: 'Display text', note }];
			return aliases.map((a) => make(a, 'alias'));
		}

		// The typed text always comes first, then matching aliases of the file
		const typed = rest.replace(/^\s+/, '');
		const lower = aliasQuery.toLowerCase();
		return [
			make(typed, 'typed'),
			...aliases.filter((a) => a !== typed && a.toLowerCase().includes(lower)).map((a) => make(a, 'alias')),
		];
	}

	renderSuggestion(item: SuggestItem, el: HTMLElement): void {
		renderSuggestItem(item, el);
	}

	selectSuggestion(item: SuggestItem, evt: MouseEvent | KeyboardEvent): void {
		if (!this.context) return;
		if (item.type === 'alias-placeholder') {
			this.close();
			return;
		}
		const { editor, start, file } = this.context;
		if (item.type === 'block') {
			this.selectBlock(item, editor, start);
			return;
		}

		const text = `${item.insertText}))`;
		editor.replaceRange(text, start, this.replaceEnd(editor));

		// Tab completes the link and keeps the cursor inside, before "))", so that # ^ | can follow.
		// For an alias it selects the alias. Enter moves the cursor after "))".
		const viaTab = 'key' in evt && evt.key === 'Tab';
		const contentEnd = { line: start.line, ch: start.ch + item.insertText.length };
		if (viaTab && item.type !== 'alias') {
			editor.setCursor(contentEnd);
			try {
				this.trigger?.(editor, file, true);
			} catch {
				// Internal method: without it the list is refreshed on the next key press
			}
			return;
		}
		if (viaTab) {
			const pipe = item.insertText.indexOf('|');
			editor.setSelection({ line: start.line, ch: start.ch + pipe + 1 }, contentEnd);
		} else {
			editor.setCursor({ line: start.line, ch: start.ch + text.length });
		}
		this.close();
	}

	/** End of the text to replace: the cursor, or the position after "))" when it follows the cursor. */
	private replaceEnd(editor: Editor): EditorPosition {
		const cursor = editor.getCursor();
		const closing = editor.getLine(cursor.line).substring(cursor.ch, cursor.ch + 2) === '))';
		return { line: cursor.line, ch: cursor.ch + (closing ? 2 : 0) };
	}

	private selectBlock(item: BlockItem, editor: Editor, start: EditorPosition): void {
		const end = this.replaceEnd(editor);

		// Before any edit, make sure that the block's line is still the same as when the list was built
		if (!item.id && item.isCurrent) {
			const line = editor.getLine(item.lastLine) as string | undefined;
			if (line === undefined || line.trimEnd() !== item.lastLineText.trimEnd()) {
				new Notice(t('notice.noteChanged'));
				return;
			}
		}

		const id = item.id ?? generateBlockId(item.taken);
		const text = `${item.insertPrefix}${id}))`;
		editor.replaceRange(text, start, end);

		let cursorLine = start.line;
		if (!item.id) {
			if (item.isCurrent) {
				this.writeBlockIdToEditor(editor, item, id);
				// The id took two new lines above the cursor
				if (!SAME_LINE_BLOCK_KINDS.has(item.kind) && item.lastLine < start.line) cursorLine += 2;
			} else {
				void this.writeBlockIdToFile(item, id);
			}
		}
		editor.setCursor({ line: cursorLine, ch: start.ch + text.length });
		this.close();
	}

	private writeBlockIdToEditor(editor: Editor, item: BlockItem, id: string): void {
		const line = editor.getLine(item.lastLine);
		const lineEnd = { line: item.lastLine, ch: line.length };
		if (SAME_LINE_BLOCK_KINDS.has(item.kind)) {
			editor.replaceRange(' ^' + id, { line: item.lastLine, ch: line.replace(/\s+$/, '').length }, lineEnd);
		} else {
			editor.replaceRange('\n\n^' + id, lineEnd);
		}
	}

	async writeBlockIdToFile(item: BlockItem, id: string): Promise<void> {
		let failed = false;
		try {
			await this.app.vault.process(item.file, (data) => {
				const res = insertBlockId(data.split('\n'), item, id);
				failed = !res;
				return res ? res.join('\n') : data;
			});
			if (failed) new Notice(t('notice.fileChanged'));
		} catch (e) {
			console.error('Blind Link: could not add the block ID', e);
			new Notice(t('notice.blockIdFailed'));
		}
	}
}

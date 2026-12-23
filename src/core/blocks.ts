/** Blocks of a note that can be linked with ^id. */
import type { CachedMetadata, ListItemCache } from 'obsidian';

const BLOCK_SECTION_TYPES = new Set(['heading', 'paragraph', 'blockquote', 'callout', 'code', 'table', 'math']);
/** For these kinds ^id goes to the end of the block's last line, for others to a line of its own. */
export const SAME_LINE_BLOCK_KINDS = new Set(['paragraph', 'list', 'heading']);

export interface NoteBlock {
	startLine: number;
	/** Last line of the shown text; for a list item it includes nested items. */
	endLine: number;
	/** Last line of the block itself: this is where ^id is written. */
	lastLine: number;
	lastLineText: string;
	kind: string;
	id: string | null;
	lines: string[];
	text: string;
}

/** Line text without inline markup, as the native block suggestion shows it. */
export function stripInline(s: string): string {
	return s
		.replace(/!?\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2')
		.replace(/!?\[\[([^\]]*)\]\]/g, '$1')
		.replace(/!?\(\(([^)|]*)\|([^)]*)\)\)/g, '$2')
		.replace(/!?\(\(([^)]*)\)\)/g, '$1')
		.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/`+([^`]*)`+/g, '$1')
		.replace(/\*\*([^*]+)\*\*/g, '$1')
		.replace(/__([^_]+)__/g, '$1')
		.replace(/(^|[^*])\*([^*\s][^*]*)\*(?!\*)/g, '$1$2')
		.replace(/(^|[\s(])_([^_]+)_(?=[\s).,;:!?]|$)/g, '$1$2')
		.replace(/~~([^~]+)~~/g, '$1')
		.replace(/==([^=]+)==/g, '$1')
		.trim();
}

function makeBlock(
	lines: string[],
	startLine: number,
	endLine: number,
	kind: string,
	id: string | undefined,
	ownEnd = endLine,
): NoteBlock {
	const shown: string[] = [];
	for (const line of lines.slice(startLine, endLine + 1)) {
		let l = line.replace(/\r$/, '');
		l = l.replace(/\s*\^[A-Za-z0-9-]+\s*$/, ''); // block ids, nested ones included, are not shown
		if (kind === 'list') l = l.replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, '');
		if (kind === 'blockquote' || kind === 'callout') l = l.replace(/^\s*>\s?/, '');
		if (kind !== 'code' && kind !== 'math' && kind !== 'table') l = stripInline(l);
		l = l.trim();
		if (l) shown.push(l);
	}
	return {
		startLine,
		endLine,
		lastLine: ownEnd,
		lastLineText: lines[ownEnd] ?? '',
		kind,
		id: id || null,
		lines: shown,
		text: shown.join('\n'),
	};
}

/**
 * All linkable blocks: headings, paragraphs, list items, quotes, code, tables.
 * As in the native suggestion, a list item is shown with its nested items, and those are listed separately too.
 */
export function extractBlocks(cache: CachedMetadata | null, content: string): NoteBlock[] {
	const lines = content.split('\n');
	const out: NoteBlock[] = [];
	const listItems: ListItemCache[] = cache?.listItems ?? [];

	// The first nested item tells where the item itself ends
	const childStart = new Map<number, number>();
	const byStart = new Map<number, ListItemCache>();
	for (const li of listItems) {
		const start = li.position.start.line;
		byStart.set(start, li);
		if (li.parent >= 0) {
			const cur = childStart.get(li.parent);
			if (cur === undefined || start < cur) childStart.set(li.parent, start);
		}
	}

	for (const sec of cache?.sections ?? []) {
		if (!BLOCK_SECTION_TYPES.has(sec.type)) continue;
		out.push(makeBlock(lines, sec.position.start.line, sec.position.end.line, sec.type, sec.id));
	}

	for (const li of listItems) {
		const start = li.position.start.line;
		let end = li.position.end.line;
		const child = childStart.get(start);
		const ownEnd = child !== undefined ? Math.max(start, child - 1) : end;
		// The shown text lasts until the end of the deepest descendant
		for (const d of listItems) {
			if (d === li || d.position.start.line <= start) continue;
			let p = d.parent;
			let guard = 0;
			while (p >= 0 && guard++ < 100) {
				if (p === start) {
					end = Math.max(end, d.position.end.line);
					break;
				}
				p = byStart.get(p)?.parent ?? -1;
			}
		}
		out.push(makeBlock(lines, start, end, 'list', li.id, ownEnd));
	}

	return out.sort((a, b) => a.startLine - b.startLine);
}

/** Random id of 6 characters (a-z, 0-9) that is not used in the file yet. */
export function generateBlockId(taken: Set<string>): string {
	const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
	for (let tries = 0; tries < 100; tries++) {
		let id = '';
		for (let i = 0; i < 6; i++) id += chars[Math.floor(Math.random() * chars.length)];
		if (!taken.has(id)) return id;
	}
	for (let n = Date.now(); ; n++) {
		const id = n.toString(36).slice(-6);
		if (!taken.has(id)) return id;
	}
}

/** Writes ^id into the lines of a file. Returns null when the block's line has changed in the meantime. */
export function insertBlockId(
	lines: string[],
	block: Pick<NoteBlock, 'lastLine' | 'lastLineText' | 'kind'>,
	id: string,
): string[] | null {
	const last = block.lastLine;
	if (lines[last] === undefined || lines[last].trimEnd() !== block.lastLineText.trimEnd()) return null;
	const cr = lines[last].endsWith('\r') ? '\r' : '';
	if (SAME_LINE_BLOCK_KINDS.has(block.kind)) {
		lines[last] = lines[last].replace(/\s+$/, '') + ' ^' + id + cr;
	} else {
		// Quotes, code and tables: the id goes on its own line after a blank one
		lines.splice(last + 1, 0, cr, '^' + id + cr);
	}
	return lines;
}

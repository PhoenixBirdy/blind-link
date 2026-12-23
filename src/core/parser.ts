/** Parsing of ((...)) and !((...)). Pure functions, no Obsidian dependencies. */

/** Half-open range [from, to) in text offsets. */
export type TextRange = [from: number, to: number];

export interface LinkToken {
	embed: boolean;
	from: number;
	to: number;
	/** Length of the opening brackets: 2 for "((", 3 for "!((". */
	openLen: number;
	contentFrom: number;
	contentTo: number;
	/** Length of the closing brackets that are already typed: 0, 1 or 2. */
	closeLen: number;
	closed: boolean;
	raw: string;
	/** Everything before the alias: "path#subpath". */
	target: string;
	alias: string | null;
	/** Offset where the visible alias text starts, -1 without an alias. */
	aliasFrom: number;
	path: string;
	/** Text after the first "#", null without it. */
	sub: string | null;
	subKind: 'block' | 'heading' | null;
}

export const FRONTMATTER_RE = /^---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;

/** Index of the first unescaped "|" (the alias separator), or -1. */
export function findUnescapedPipe(str: string): number {
	for (let i = 0; i < str.length; i++) {
		if (str[i] === '\\') {
			i++;
			continue;
		}
		if (str[i] === '|') return i;
	}
	return -1;
}

/** Ranges of inline code in one line: a run of n backticks is closed by a run of the same length. */
function inlineCodeRanges(line: string, offset: number): TextRange[] {
	const ranges: TextRange[] = [];
	let i = 0;
	while (i < line.length) {
		if (line[i] !== '`') {
			i++;
			continue;
		}
		let j = i;
		while (j < line.length && line[j] === '`') j++;
		const n = j - i;
		let k = j;
		let found = -1;
		while (k < line.length) {
			const c = line.indexOf('`', k);
			if (c === -1) break;
			let e = c;
			while (e < line.length && line[e] === '`') e++;
			if (e - c === n) {
				found = e;
				break;
			}
			k = e;
		}
		if (found !== -1) {
			ranges.push([offset + i, offset + found]);
			i = found;
		} else {
			i = j;
		}
	}
	return ranges;
}

/** Width of the leading whitespace in columns (a tab moves to the next multiple of 4). */
function indentColumns(line: string): number {
	let cols = 0;
	for (const c of line) {
		if (c === ' ') cols++;
		else if (c === '\t') cols += 4 - (cols % 4);
		else break;
	}
	return cols;
}

/**
 * Ranges where links are not recognized: frontmatter, fenced code, indented code and inline code.
 * Returns a sorted array of [from, to).
 */
export function findExcludedRanges(text: string): TextRange[] {
	const ranges: TextRange[] = [];
	const len = text.length;
	let pos = 0;

	// Frontmatter: only at the very beginning and only when it is closed
	const fm = FRONTMATTER_RE.exec(text);
	if (fm) {
		ranges.push([0, fm[0].length]);
		pos = fm[0].length;
	}

	let fence: { ch: string; len: number; start: number } | null = null;
	// Indented code starts only after a blank line (or continues indented code) and never inside a list,
	// where the indent is a continuation of the item
	let prevBlank = true;
	let prevIndented = false;
	let inList = false;

	while (pos < len) {
		let end = text.indexOf('\n', pos);
		if (end === -1) end = len;
		const line = text.slice(pos, end);

		if (fence) {
			prevBlank = true; // indented code may start right after a fenced block
			prevIndented = false;
			const close = /^[ \t]*(`{3,}|~{3,})[ \t]*$/.exec(line);
			if (close && close[1][0] === fence.ch && close[1].length >= fence.len) {
				ranges.push([fence.start, end]);
				fence = null;
			}
			pos = end + 1;
			continue;
		}

		if (/^\s*$/.test(line)) {
			prevBlank = true;
			pos = end + 1;
			continue;
		}

		const cols = indentColumns(line);
		if (cols >= 4 && (prevBlank || prevIndented) && !inList) {
			ranges.push([pos, end]);
			prevIndented = true;
			prevBlank = false;
			pos = end + 1;
			continue;
		}
		prevIndented = false;
		prevBlank = false;
		if (cols < 4) inList = /^\s*(?:[-*+]|\d{1,9}[.)])(?:\s|$)/.test(line);

		const open = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(line);
		if (open && !(open[1][0] === '`' && open[2].includes('`'))) {
			fence = { ch: open[1][0], len: open[1].length, start: pos };
		} else {
			ranges.push(...inlineCodeRanges(line, pos));
		}
		pos = end + 1;
	}

	// An unclosed fence lasts until the end of the text
	if (fence) ranges.push([fence.start, len]);

	return ranges;
}

/**
 * Finds all blind links in the text.
 * Links that are still being typed are returned too, with closed = false.
 */
export function parseLinks(text: string, excluded: TextRange[] = []): LinkToken[] {
	const tokens: LinkToken[] = [];
	const re = /(!?)\(\(/g;
	const nextRe = /!?\(\(/g;
	let ei = 0;
	let m: RegExpExecArray | null;

	while ((m = re.exec(text)) !== null) {
		const start = m.index;

		while (ei < excluded.length && excluded[ei][1] <= start) ei++;
		if (ei < excluded.length && excluded[ei][0] <= start) {
			re.lastIndex = excluded[ei][1];
			continue;
		}

		const open = start + m[0].length;

		let lineEnd = text.indexOf('\n', open);
		if (lineEnd === -1) lineEnd = text.length;

		// A link never leaves its line and never reaches into the next "((" / "!(("
		nextRe.lastIndex = open;
		const next = nextRe.exec(text);
		const limit = next && next.index < lineEnd ? next.index : lineEnd;

		const rel = text.slice(open, limit).indexOf('))');
		const closed = rel !== -1;
		let contentTo = closed ? open + rel : limit;
		let closeLen = closed ? 2 : 0;
		// Only one of the two closing brackets is typed
		if (!closed && contentTo > open && text[contentTo - 1] === ')') {
			contentTo--;
			closeLen = 1;
		}

		const raw = text.slice(open, contentTo);
		const pipe = findUnescapedPipe(raw);
		const target = (pipe === -1 ? raw : raw.slice(0, pipe)).trim();
		const alias = pipe === -1 ? null : raw.slice(pipe + 1).trim();
		let aliasFrom = -1;
		if (pipe !== -1) {
			let k = pipe + 1;
			while (k < raw.length && /\s/.test(raw[k])) k++;
			aliasFrom = open + k;
		}

		const hash = target.indexOf('#');
		const path = (hash === -1 ? target : target.slice(0, hash)).trim();
		const sub = hash === -1 ? null : target.slice(hash + 1).trim();
		const subKind = sub === null ? null : sub.startsWith('^') ? 'block' : 'heading';

		const to = contentTo + closeLen;
		tokens.push({
			embed: m[1] === '!',
			from: start,
			to,
			openLen: m[0].length,
			contentFrom: open,
			contentTo,
			closeLen,
			closed,
			raw,
			target,
			alias,
			aliasFrom,
			path,
			sub,
			subKind,
		});

		re.lastIndex = to;
	}

	return tokens;
}

/** Text shown for a link: the alias, or "path > subpath" without one. */
export function linkDisplayText(token: LinkToken): string {
	if (token.path) return token.path + (token.sub ? ' > ' + token.sub : '');
	return token.sub || token.target;
}

/** Collects blind links of one file for the backlinks index. */
import { parseLinks } from './parser';
import { rewriteExcludedRanges } from './rewrite';

export interface BlindLinkMatch {
	path: string;
	line: number;
	lineText: string;
	/** Offsets inside lineText. */
	from: number;
	to: number;
}

function lineStartsOf(text: string): number[] {
	const starts = [0];
	for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
	return starts;
}

/** Binary search for the line that contains the offset. */
function lineIndexAt(starts: number[], pos: number): number {
	let lo = 0;
	let hi = starts.length - 1;
	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1;
		if (starts[mid] <= pos) lo = mid;
		else hi = mid - 1;
	}
	return lo;
}

export function collectBlindLinks(content: string): BlindLinkMatch[] {
	if (!content.includes('((')) return [];
	const out: BlindLinkMatch[] = [];
	const starts = lineStartsOf(content);
	for (const token of parseLinks(content, rewriteExcludedRanges(content))) {
		if (!token.closed || !token.path) continue; // ((#Heading)) links to its own note: not a backlink
		const line = lineIndexAt(starts, token.from);
		const lineStart = starts[line];
		const lineEnd = line + 1 < starts.length ? starts[line + 1] - 1 : content.length;
		const lineText = content.slice(lineStart, lineEnd).replace(/\r$/, '');
		out.push({
			path: token.path,
			line,
			lineText,
			from: token.from - lineStart,
			to: Math.min(token.to - lineStart, lineText.length),
		});
	}
	return out;
}

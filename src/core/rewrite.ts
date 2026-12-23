/** Pure functions that update ((...)) after a file is renamed or moved, or a heading is changed. */
import { FRONTMATTER_RE, findExcludedRanges, findUnescapedPipe, parseLinks } from './parser';
import type { LinkToken, TextRange } from './parser';

/** Ranges that must not be rewritten: code. Frontmatter is allowed, property links live there. */
export function rewriteExcludedRanges(text: string): TextRange[] {
	const ranges = findExcludedRanges(text);
	const fm = FRONTMATTER_RE.exec(text);
	if (fm && ranges.length && ranges[0][0] === 0 && ranges[0][1] === fm[0].length) ranges.shift();
	return ranges;
}

/** Returns new link content (the text between the brackets), or null to leave the link as it is. */
export type LinkDecision = (token: LinkToken, content: string) => string | null;

export function rewriteBlindLinks(text: string, decide: LinkDecision): { text: string; count: number } {
	const tokens = parseLinks(text, rewriteExcludedRanges(text)).filter((token) => token.closed);
	let out = text;
	let count = 0;
	for (let i = tokens.length - 1; i >= 0; i--) {
		const token = tokens[i];
		const old = text.slice(token.contentFrom, token.contentTo);
		const res = decide(token, old);
		if (res === null || res === old) continue;
		out = out.slice(0, token.contentFrom) + res + out.slice(token.contentTo);
		count++;
	}
	return { text: out, count };
}

/** The part of the content before the first #, ^ or | is the file path. */
export function splitLinkPath(content: string): { lead: string; path: string; trail: string; rest: string } {
	const m = /^(\s*)([^#^|]*?)(\s*)([#^|][\s\S]*)?$/.exec(content);
	if (!m) return { lead: '', path: content.trim(), trail: '', rest: '' };
	return { lead: m[1], path: m[2], trail: m[3], rest: m[4] || '' };
}

export function replaceLinkPath(content: string, newPath: string): string {
	const p = splitLinkPath(content);
	return p.lead + newPath + p.trail + p.rest;
}

/** Did a link with this path point to the file at oldPath? Accepts a full path or its tail, with or without .md. */
export function linkPathMatchesOld(linkPath: string, oldPath: string): boolean {
	let lp = linkPath.trim().toLowerCase();
	if (!lp) return false;
	if (lp.startsWith('/')) lp = lp.slice(1);
	const full = oldPath.toLowerCase();
	const noExt = full.replace(/\.md$/, '');
	return lp === full || lp === noExt || full.endsWith('/' + lp) || noExt.endsWith('/' + lp);
}

/** The heading as it is written in a link: Obsidian replaces some characters with spaces. */
export function cleanHeadingForLink(heading: string): string {
	return heading
		.replace(/([:#|^\\\r\n]|%%|\[\[|\]\])/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

/** Replaces a heading in link content such as "File#Heading#Sub|alias". Returns null if it is not there. */
export function replaceHeadingInContent(content: string, oldHeading: string, newHeading: string): string | null {
	const pipe = findUnescapedPipe(content);
	const left = pipe === -1 ? content : content.slice(0, pipe);
	const right = pipe === -1 ? '' : content.slice(pipe);
	const hash = left.indexOf('#');
	if (hash === -1) return null;
	const head = left.slice(0, hash + 1);
	const want = cleanHeadingForLink(oldHeading).toLowerCase();
	let changed = false;
	const parts = left
		.slice(hash + 1)
		.split('#')
		.map((part) => {
			if (part.trim().startsWith('^')) return part;
			if (cleanHeadingForLink(part).toLowerCase() !== want) return part;
			changed = true;
			return newHeading;
		});
	return changed ? head + parts.join('#') + right : null;
}

export interface HeadingChange {
	from: string;
	to: string;
}

/** What changed between two heading lists. Only unambiguous replacements are reported. */
export function diffHeadings(oldList: string[], newList: string[]): HeadingChange[] {
	let a = 0;
	while (a < oldList.length && a < newList.length && oldList[a] === newList[a]) a++;
	let b = 0;
	while (
		b < oldList.length - a &&
		b < newList.length - a &&
		oldList[oldList.length - 1 - b] === newList[newList.length - 1 - b]
	) {
		b++;
	}
	const o = oldList.slice(a, oldList.length - b);
	const n = newList.slice(a, newList.length - b);
	if (!o.length || o.length !== n.length) return [];
	return o
		.map((from, i) => ({ from, to: n[i] }))
		.filter((x) => cleanHeadingForLink(x.from) !== cleanHeadingForLink(x.to));
}

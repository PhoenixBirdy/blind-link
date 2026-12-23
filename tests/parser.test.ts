import { describe, expect, it } from 'vitest';
import { findExcludedRanges, linkDisplayText, parseLinks } from '../src/core/parser';

const targets = (text: string) => parseLinks(text, findExcludedRanges(text)).map((token) => token.target);

describe('parseLinks', () => {
	it('splits a link into path, subpath and alias', () => {
		const [token] = parseLinks('see ((Folder/Note#Heading|my text)) here');
		expect(token).toMatchObject({
			embed: false,
			closed: true,
			target: 'Folder/Note#Heading',
			path: 'Folder/Note',
			sub: 'Heading',
			subKind: 'heading',
			alias: 'my text',
		});
	});

	it('recognizes embeds and block links', () => {
		const [token] = parseLinks('!((Note#^abc123))');
		expect(token).toMatchObject({ embed: true, openLen: 3, sub: '^abc123', subKind: 'block', alias: null });
	});

	it('keeps an empty alias apart from no alias', () => {
		expect(parseLinks('((Note|))')[0].alias).toBe('');
		expect(parseLinks('((Note))')[0].alias).toBeNull();
	});

	it('returns links that are still being typed', () => {
		expect(parseLinks('((No')[0]).toMatchObject({ closed: false, closeLen: 0, target: 'No' });
		expect(parseLinks('((No)')[0]).toMatchObject({ closed: false, closeLen: 1, target: 'No' });
	});

	it('does not cross a line or the next link', () => {
		expect(parseLinks('((A ((B))').map((token) => token.closed)).toEqual([false, true]);
		expect(parseLinks('((A\nB))')[0].closed).toBe(false);
	});

	it('shows "path > subpath" when there is no alias', () => {
		expect(linkDisplayText(parseLinks('((Note#Heading))')[0])).toBe('Note > Heading');
		expect(linkDisplayText(parseLinks('((#Heading))')[0])).toBe('Heading');
	});
});

describe('findExcludedRanges', () => {
	it('skips code and frontmatter', () => {
		expect(targets('---\nup: ((A))\n---\n((B))')).toEqual(['B']);
		expect(targets('`((A))` ((B)) ``((C)) ` ``')).toEqual(['B']);
		expect(targets('```\n((A))\n```\n((B))')).toEqual(['B']);
		expect(targets('~~~\n((A))')).toEqual([]);
		expect(targets('text\n\n    ((A))\n\n((B))')).toEqual(['B']);
	});

	it('does not take a nested list for indented code', () => {
		expect(targets('- item\n\n    - ((A))')).toEqual(['A']);
	});
});

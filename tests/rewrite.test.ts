import { describe, expect, it } from 'vitest';
import {
	diffHeadings,
	linkPathMatchesOld,
	replaceHeadingInContent,
	replaceLinkPath,
	rewriteBlindLinks,
} from '../src/core/rewrite';

describe('rewriteBlindLinks', () => {
	it('changes links in text and frontmatter, but not in code', () => {
		const text = '---\nup: "((Old))"\n---\n((Old#H|x)) `((Old))` !((Old))';
		const result = rewriteBlindLinks(text, (_token, content) => replaceLinkPath(content, 'New'));
		expect(result).toEqual({ text: '---\nup: "((New))"\n---\n((New#H|x)) `((Old))` !((New))', count: 3 });
	});

	it('leaves the text alone when nothing is decided', () => {
		expect(rewriteBlindLinks('((A)) ((B))', () => null)).toEqual({ text: '((A)) ((B))', count: 0 });
	});
});

describe('linkPathMatchesOld', () => {
	it('accepts a full path, a path without .md and a short name', () => {
		for (const link of ['Folder/Note.md', 'folder/note', 'Note', '/Folder/Note']) {
			expect(linkPathMatchesOld(link, 'Folder/Note.md')).toBe(true);
		}
		expect(linkPathMatchesOld('ote', 'Folder/Note.md')).toBe(false);
		expect(linkPathMatchesOld('', 'Folder/Note.md')).toBe(false);
	});
});

describe('headings', () => {
	it('replaces only the matching heading', () => {
		expect(replaceHeadingInContent('Note#One#Two|Two', 'Two', 'Three')).toBe('Note#One#Three|Two');
		expect(replaceHeadingInContent('Note#^two', 'two', 'Three')).toBeNull();
		expect(replaceHeadingInContent('Note', 'two', 'Three')).toBeNull();
	});

	it('finds a renamed heading and ignores added or removed ones', () => {
		expect(diffHeadings(['A', 'B', 'C'], ['A', 'X', 'C'])).toEqual([{ from: 'B', to: 'X' }]);
		expect(diffHeadings(['A', 'B'], ['A', 'X', 'B'])).toEqual([]);
	});
});

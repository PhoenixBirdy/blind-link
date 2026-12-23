import type { CachedMetadata } from 'obsidian';
import { describe, expect, it } from 'vitest';
import { collectBlindLinks } from '../src/core/backlinks';
import { extractBlocks, generateBlockId, insertBlockId } from '../src/core/blocks';
import { embedKindOf } from '../src/core/embed-kinds';
import { quoteBlindFrontmatter } from '../src/core/frontmatter';

const position = (start: number, end: number) => ({
	start: { line: start, col: 0, offset: 0 },
	end: { line: end, col: 0, offset: 0 },
});

describe('blocks', () => {
	const content = 'Some **bold** text ^id1\n\n- parent\n  - child';
	const cache: CachedMetadata = {
		sections: [
			{ type: 'paragraph', position: position(0, 0), id: 'id1' },
			{ type: 'list', position: position(2, 3) },
		],
		listItems: [
			{ parent: -2, position: position(2, 2) },
			{ parent: 2, position: position(3, 3) },
		],
	};

	it('lists blocks without markup, list items together with nested ones', () => {
		const blocks = extractBlocks(cache, content);
		expect(blocks.map((block) => block.text)).toEqual(['Some bold text', 'parent\nchild', 'child']);
		expect(blocks[0].id).toBe('id1');
		expect(blocks[1].lastLine).toBe(2); // the id goes to the parent line, not after the child
	});

	it('writes the id to the same line or below the block', () => {
		const paragraph = { lastLine: 0, lastLineText: 'text', kind: 'paragraph' };
		expect(insertBlockId(['text'], paragraph, 'abc')).toEqual(['text ^abc']);
		expect(insertBlockId(['> q'], { lastLine: 0, lastLineText: '> q', kind: 'blockquote' }, 'abc')).toEqual([
			'> q',
			'',
			'^abc',
		]);
	});

	it('does not write the id when the line has changed', () => {
		expect(insertBlockId(['other'], { lastLine: 0, lastLineText: 'text', kind: 'paragraph' }, 'abc')).toBeNull();
	});

	it('generates ids of 6 characters', () => {
		expect(generateBlockId(new Set())).toMatch(/^[a-z0-9]{6}$/);
	});
});

describe('quoteBlindFrontmatter', () => {
	it('quotes link values and nothing else', () => {
		expect(quoteBlindFrontmatter('---\nup: ((A))\nlist:\n  - ((B))\nn: 1\n---\n((C))')).toBe(
			'---\nup: "((A))"\nlist:\n  - "((B))"\nn: 1\n---\n((C))',
		);
		expect(quoteBlindFrontmatter('---\nup: "((A))"\n---')).toBeNull();
		expect(quoteBlindFrontmatter('up: ((A))')).toBeNull();
	});
});

describe('collectBlindLinks', () => {
	it('finds links to other notes with their lines', () => {
		expect(collectBlindLinks('one\nsee ((Note|n)) and ((#Self))')).toEqual([
			{ path: 'Note', line: 1, lineText: 'see ((Note|n)) and ((#Self))', from: 4, to: 14 },
		]);
	});
});

describe('embedKindOf', () => {
	it('uses the file extension, or the link when there is no file', () => {
		expect(embedKindOf({ extension: 'PDF' }, 'x')).toBe('pdf');
		expect(embedKindOf(null, 'image.png')).toBe('image');
		expect(embedKindOf(null, 'Some note')).toBe('md');
		expect(embedKindOf({ extension: 'zip' }, '')).toBe('file');
	});
});

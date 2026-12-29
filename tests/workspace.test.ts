import type { App } from 'obsidian';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { allDocuments } from '../src/workspace';

describe('allDocuments', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('works at startup, when the layout is not ready and rootSplit is null', () => {
		const main = {};
		vi.stubGlobal('activeDocument', main);
		const app = { workspace: { rootSplit: null, iterateAllLeaves: () => {} } } as unknown as App;
		expect(allDocuments(app)).toEqual([main]);
	});
});

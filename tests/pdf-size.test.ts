import { describe, expect, it } from 'vitest';
import { pdfHeightParam } from '../src/embeds/pdf-size';

describe('pdfHeightParam', () => {
	it('reads the height from the link', () => {
		expect(pdfHeightParam('page=10&height=300')).toBe(300);
		expect(pdfHeightParam('height=300&page=10')).toBe(300);
		expect(pdfHeightParam('page=10')).toBeNull();
		expect(pdfHeightParam(null)).toBeNull();
	});
});

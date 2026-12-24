import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The review of the community directory warns about these and lowers the rating of the plugin
describe('styles.css', () => {
	const css = readFileSync('styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

	it.each([
		['!important', /!\s*important/],
		[':has()', /:has\(/],
		['separate text-decoration properties', /text-decoration-(line|style|color|thickness)\s*:/],
	])('has no %s', (_name, pattern) => {
		expect(css).not.toMatch(pattern);
	});
});

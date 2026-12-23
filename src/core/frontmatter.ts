/** Quotes around ((link)) values in frontmatter. */

/** Quotes a YAML value: double quotes like Obsidian does, single quotes when the value has " or \ inside. */
export function yamlQuote(value: string): string {
	if (!value.includes('"') && !value.includes('\\')) return `"${value}"`;
	if (!value.includes("'")) return `'${value}'`;
	return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * When Obsidian writes a property it drops the quotes around ((link)), because YAML does not need them.
 * This puts them back, as with native [[links]]. Returns null when there is nothing to change.
 */
export function quoteBlindFrontmatter(data: string): string | null {
	if (!/^---[ \t]*\r?\n/.test(data)) return null;
	const lines = data.split('\n');
	let end = -1;
	for (let i = 1; i < lines.length; i++) {
		if (/^(---|\.\.\.)[ \t]*\r?$/.test(lines[i])) {
			end = i;
			break;
		}
	}
	if (end === -1) return null;
	let changed = false;
	for (let i = 1; i < end; i++) {
		const raw = lines[i];
		const line = raw.replace(/\r$/, '');
		const m = /^(\s*(?:-[ \t]+|[^\s#:'"-][^:]*:[ \t]+))(\(\(.*\)\))[ \t]*$/.exec(line);
		if (!m) continue;
		lines[i] = m[1] + yamlQuote(m[2]) + (raw.endsWith('\r') ? '\r' : '');
		changed = true;
	}
	return changed ? lines.join('\n') : null;
}

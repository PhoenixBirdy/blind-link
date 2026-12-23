/**
 * Text runs: neighbouring text nodes of one paragraph, list item or cell.
 * Inline elements (strong, em, a.tag...) continue a run; blocks, <br>, code and ordinary links end it.
 */
const SKIP_SELECTOR =
	'code, pre, a:not(.tag), script, style, textarea, svg, .blind-embed-native-container, .metadata-container, .frontmatter, .math, .copy-code-button';
const BLOCK_TAGS = new Set(
	(
		'P DIV LI UL OL TABLE THEAD TBODY TFOOT TR TD TH H1 H2 H3 H4 H5 H6 BLOCKQUOTE DL DT DD ' +
		'SECTION ARTICLE HR FIGURE FIGCAPTION DETAILS SUMMARY CAPTION BR'
	).split(' '),
);

export function collectTextRuns(root: Element): Text[][] {
	const runs: Text[][] = [];
	if (root.matches(SKIP_SELECTOR)) return runs;
	let current: Text[] = [];
	const flush = () => {
		if (current.length) runs.push(current);
		current = [];
	};
	const walk = (node: Node) => {
		for (let child = node.firstChild; child; child = child.nextSibling) {
			if (child.nodeType === Node.TEXT_NODE) {
				current.push(child as Text);
				continue;
			}
			if (child.nodeType !== Node.ELEMENT_NODE) continue;
			const el = child as Element;
			if (el.matches(SKIP_SELECTOR)) {
				flush();
			} else if (BLOCK_TAGS.has(el.tagName)) {
				flush();
				walk(el);
				flush();
			} else {
				walk(el);
			}
		}
	};
	walk(root);
	flush();
	return runs;
}

/** Element that owns a text node: its parent, or the parent of a tag (#tag) for text inside one. */
export function textOwner(node: Text): Element | null {
	const el = node.parentElement;
	return el?.matches('a.tag') ? el.parentElement : el;
}

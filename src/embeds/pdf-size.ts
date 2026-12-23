/**
 * Keeps a PDF embed scrollable.
 *
 * The pages scroll inside the embed only when its height is definite. When the height comes from the content,
 * the page area grows to the whole document and is cut off: the wheel does nothing. Then the height is fixed here.
 * The rest of the layout is in styles.css.
 */
import type { LinkToken } from '../core/parser';

/** Height from "#page=10&height=300", or null. */
export function pdfHeightParam(sub: string | null): number | null {
	const m = /(?:^|&)height=(\d+)(?:px)?(?:&|$)/.exec(sub ?? '');
	return m ? Number(m[1]) : null;
}

/** Safe to call many times: does nothing while the pages scroll as they should. */
export function keepPdfScrollable(wrapper: HTMLElement, token: LinkToken): void {
	const embed = wrapper.querySelector<HTMLElement>('.pdf-embed');
	const scroller = embed?.querySelector<HTMLElement>('.pdf-viewer-container');
	if (!embed || !scroller) return;
	const visible = embed.clientHeight;
	if (!visible || scroller.clientHeight <= visible) return;

	// Obsidian may have opened a page already by scrolling an element around the pages: keep that position
	let position = scroller.scrollTop;
	for (let el = scroller.parentElement; el && el !== wrapper; el = el.parentElement) {
		position += el.scrollTop;
		el.scrollTop = 0;
	}
	embed.setCssStyles({ height: `${pdfHeightParam(token.sub) ?? embed.offsetHeight}px` });
	scroller.scrollTop = position;
}

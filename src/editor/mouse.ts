import type { EditorView } from '@codemirror/view';
import { parseLinks } from '../core/parser';
import { getPlugin } from '../runtime';
import { getActiveLineNumbers, getEditorSourcePath, isLivePreview } from './state';

/**
 * Clicks on a link with hidden brackets in Live Preview, as with native links:
 *  - on the text: open the link (Ctrl/Cmd: in a new tab);
 *  - next to it: put the cursor before "((" or after "))", so that the link can be edited.
 */
export function handleBlindMouseDown(event: MouseEvent, view: EditorView): boolean {
	const app = getPlugin()?.app;
	if (event.button !== 0 || event.shiftKey || event.altKey) return false;
	if (!app || !isLivePreview(view.state)) return false;
	const target = event.target as Element | null;
	if (target?.closest?.('.blind-embed-native-container')) return false;

	const href = target?.closest?.('.blind-link-rendered')?.getAttribute('data-blind-link');
	if (href) {
		event.preventDefault();
		event.stopPropagation();
		void app.workspace.openLinkText(href, getEditorSourcePath(view.state), event.ctrlKey || event.metaKey);
		return true;
	}

	const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
	if (pos === null) return false;
	const line = view.state.doc.lineAt(pos);
	if (getActiveLineNumbers(view.state).has(line.number)) return false;
	for (const token of parseLinks(line.text)) {
		if (!token.closed) continue;
		const from = line.from + token.from;
		const to = line.from + token.to;
		if (pos <= from || pos >= to) continue;
		const start = view.coordsAtPos(from);
		const end = view.coordsAtPos(to);
		if (!start || !end) return false;
		const anchor = event.clientX <= (start.left + end.right) / 2 ? from : to;
		view.dispatch({ selection: { anchor }, userEvent: 'select.pointer' });
		view.focus();
		event.preventDefault();
		return true;
	}
	return false;
}

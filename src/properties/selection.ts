/** Selection inside a property field, in characters of its text. */
import { debugLog } from '../debug/log';

export interface SelectionOffsets {
	start: number;
	end: number;
}

export function getSelectionOffsets(field: HTMLElement): SelectionOffsets | null {
	const sel = field.ownerDocument.getSelection();
	if (!sel?.rangeCount) return null;
	const range = sel.getRangeAt(0);
	if (!field.contains(range.startContainer) || !field.contains(range.endContainer)) return null;
	const offset = (node: Node, nodeOffset: number) => {
		const before = field.ownerDocument.createRange();
		before.selectNodeContents(field);
		before.setEnd(node, nodeOffset);
		return before.toString().length;
	};
	return {
		start: offset(range.startContainer, range.startOffset),
		end: offset(range.endContainer, range.endOffset),
	};
}

function selectRange(field: HTMLElement, range: Range): void {
	const sel = field.ownerDocument.getSelection();
	sel?.removeAllRanges();
	sel?.addRange(range);
}

/** Selects the whole text, as the native field does with a link. */
export function selectFieldText(field: HTMLElement): void {
	const range = field.ownerDocument.createRange();
	range.selectNodeContents(field);
	selectRange(field, range);
}

export function setSelectionOffsets(field: HTMLElement, from: number, to: number): void {
	const node = field.firstChild;
	if (node?.nodeType !== Node.TEXT_NODE) {
		selectFieldText(field);
		return;
	}
	const length = node.nodeValue?.length ?? 0;
	const clamp = (n: number) => Math.max(0, Math.min(n, length));
	const range = field.ownerDocument.createRange();
	range.setStart(node, clamp(from));
	range.setEnd(node, clamp(to));
	selectRange(field, range);
}

export function setCaretOffset(field: HTMLElement, offset: number): void {
	if (field.firstChild?.nodeType === Node.TEXT_NODE) {
		setSelectionOffsets(field, offset, offset);
		return;
	}
	const range = field.ownerDocument.createRange();
	range.selectNodeContents(field);
	range.collapse(false);
	selectRange(field, range);
}

/** Like getSelectionOffsets, but selects the whole link when the selection is outside the field. */
export function ensureSelection(field: HTMLElement): SelectionOffsets | null {
	const offsets = getSelectionOffsets(field);
	if (offsets || !(field.textContent ?? '').includes('((')) return offsets;
	debugLog(() => 'selection was outside the field: selecting the whole link');
	selectFieldText(field);
	return getSelectionOffsets(field);
}

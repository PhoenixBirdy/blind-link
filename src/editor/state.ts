/** Helpers that read the state of an Obsidian editor. */
import { StateEffect } from '@codemirror/state';
import type { EditorState } from '@codemirror/state';
import { editorInfoField, editorLivePreviewField } from 'obsidian';
import { getPlugin } from '../runtime';

/** Rebuild the decorations: files were created, deleted or renamed. */
export const refreshEffect = StateEffect.define<null>();

/** Path of the file shown in this editor. */
export function getEditorSourcePath(state: EditorState): string {
	const file = state.field(editorInfoField, false)?.file;
	return (file ?? getPlugin()?.app.workspace.getActiveFile())?.path ?? '';
}

export function isLivePreview(state: EditorState): boolean {
	return state.field(editorLivePreviewField, false) === true;
}

/** Numbers of the lines with a cursor or a selection. */
export function getActiveLineNumbers(state: EditorState): Set<number> {
	const lines = new Set<number>();
	for (const range of state.selection.ranges) {
		const first = state.doc.lineAt(range.from).number;
		const last = state.doc.lineAt(range.to).number;
		for (let n = first; n <= last && n - first < 5000; n++) lines.add(n);
	}
	return lines;
}

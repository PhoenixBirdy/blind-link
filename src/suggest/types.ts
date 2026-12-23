import type { Editor, SearchMatches, TFile } from 'obsidian';
import { findUnescapedPipe } from '../core/parser';
import type { NoteBlock } from '../core/blocks';

export interface FileItem {
	type: 'file';
	label: string;
	file: TFile;
	insertText: string;
	matches: SearchMatches;
	folder: string;
}

export interface HeadingItem {
	type: 'heading';
	label: string;
	level: number;
	file: TFile;
	insertText: string;
}

export interface BlockItem extends NoteBlock {
	type: 'block';
	file: TFile;
	/** The block is in the note that is being edited. */
	isCurrent: boolean;
	/** Ids that are already used in the file, in lower case. */
	taken: Set<string>;
	insertPrefix: string;
}

export interface AliasItem {
	type: 'alias';
	kind: 'typed' | 'alias';
	label: string;
	note: string;
	insertText: string;
}

/** "Display text": only a hint, cannot be inserted. */
export interface AliasPlaceholderItem {
	type: 'alias-placeholder';
	label: string;
	note: string;
}

export type SuggestItem = FileItem | HeadingItem | BlockItem | AliasItem | AliasPlaceholderItem;

/** What suggestions depend on. There is no editor when a property is edited. */
export interface SuggestQuery {
	query: string;
	file: TFile | null;
	editor: Editor | null;
}

/** Hints at the bottom of the file suggestion, as in the native one. */
export const LINK_HINTS = [
	{ command: '#', purpose: 'to link heading' },
	{ command: '^', purpose: 'to link blocks' },
	{ command: '|', purpose: 'to change display text' },
];

/** The query is a file name so far: no #, ^ or |. */
export function isFileModeQuery(query: string): boolean {
	return !query.includes('^') && !query.includes('#') && findUnescapedPipe(query) === -1;
}

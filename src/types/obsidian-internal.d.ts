/**
 * Parts of Obsidian that are not in the public typings.
 * Everything here is optional on purpose: the plugin checks for it at runtime and falls back if it is missing.
 */
import type { EditorView } from '@codemirror/view';
import type { Component, TFile } from 'obsidian';

declare module 'obsidian' {
	interface EmbedCreatorContext {
		app: App;
		containerEl: HTMLElement;
		linktext: string;
		sourcePath: string;
		depth: number;
		displayMode: boolean;
		showInline: boolean;
		state: Record<string, unknown>;
	}

	interface EmbedComponent extends Component {
		loadFile?: () => Promise<void> | void;
	}

	type EmbedCreator = (context: EmbedCreatorContext, file: TFile, subpath: string) => EmbedComponent | null;

	interface App {
		embedRegistry?: {
			getEmbedCreator?: (file: TFile) => EmbedCreator | null;
		};
	}

	interface Vault {
		getConfig?: (key: string) => unknown;
	}

	interface Editor {
		cm?: EditorView;
	}

	interface EditorSuggest<T> {
		suggestions?: { values?: T[]; selectedItem?: number };
		trigger?: (editor: Editor, file: TFile, openIfEmpty: boolean) => void;
	}
}

/** Highlighting of blind links and embeds in Source mode and Live Preview. */
import { RangeSetBuilder, StateField } from '@codemirror/state';
import type { EditorState, Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin } from '@codemirror/view';
import type { DecorationSet, ViewUpdate } from '@codemirror/view';
import { findExcludedRanges, parseLinks } from '../core/parser';
import type { LinkToken } from '../core/parser';
import { resolveBlindTarget } from '../core/resolver';
import { getPlugin } from '../runtime';
import { BlindEmbedWidget } from './embed-widget';
import { handleBlindMouseDown } from './mouse';
import { getActiveLineNumbers, getEditorSourcePath, isLivePreview, refreshEffect } from './state';

// Classes of native brackets, but without cm-link: with it Obsidian highlights the brackets on hover
const BRACKET_START = Decoration.mark({ class: 'cm-formatting-link cm-formatting-link-start blind-bracket' });
const BRACKET_END = Decoration.mark({ class: 'cm-formatting-link cm-formatting-link-end blind-bracket' });
const HIDDEN = Decoration.replace({});

type Builder = RangeSetBuilder<Decoration>;

/** rendered: the brackets are hidden, so the text behaves like a link (pointer, opens on click). */
function linkMark(token: LinkToken, unresolved: boolean, rendered: boolean): Decoration {
	return Decoration.mark({
		class: 'blind-link-text' + (rendered ? ' blind-link-rendered' : '') + (unresolved ? ' is-unresolved' : ''),
		attributes: { 'data-blind-link': token.target },
	});
}

/** The link as typed: brackets and text. */
function addSourceLink(builder: Builder, token: LinkToken, unresolved: boolean): void {
	builder.add(token.from, token.from + token.openLen, BRACKET_START);
	if (token.contentTo > token.contentFrom) {
		builder.add(token.contentFrom, token.contentTo, linkMark(token, unresolved, false));
	}
	if (token.closeLen > 0) builder.add(token.contentTo, token.to, BRACKET_END);
}

/** Live Preview, the cursor is on another line: only the display text is visible. */
function addRenderedLink(builder: Builder, token: LinkToken, unresolved: boolean, sourcePath: string): void {
	if (token.embed) {
		const widget = new BlindEmbedWidget(token, sourcePath, false);
		builder.add(token.from, token.to, Decoration.replace({ widget }));
		return;
	}

	let visibleFrom = token.alias !== null ? token.aliasFrom : token.contentFrom;
	// ((#Heading)) and ((#^id)) are shown without "#", but ((File#Heading)) keeps it, like native links
	if (token.alias === null && token.path === '' && token.sub) {
		visibleFrom = token.contentFrom + token.raw.indexOf('#') + 1;
	}
	if (visibleFrom >= token.contentTo) {
		builder.add(token.from, token.to, HIDDEN); // empty alias: the link is invisible
		return;
	}
	builder.add(token.from, visibleFrom, HIDDEN);
	builder.add(visibleFrom, token.contentTo, linkMark(token, unresolved, true));
	if (token.to > token.contentTo) builder.add(token.contentTo, token.to, HIDDEN);
}

function buildDecorations(view: EditorView): DecorationSet {
	const builder = new RangeSetBuilder<Decoration>();
	const { state, visibleRanges } = view;
	const app = getPlugin()?.app;
	if (!visibleRanges.length || !app) return builder.finish();

	// The text is parsed from the start of the document, so that frontmatter and fenced code are found correctly
	// and a link at the edge of the visible area is not cut
	const lastTo = state.doc.lineAt(visibleRanges[visibleRanges.length - 1].to).to;
	const text = state.doc.sliceString(0, lastTo);
	const sourcePath = getEditorSourcePath(state);
	const live = isLivePreview(state);
	const activeLines = getActiveLineNumbers(state);

	for (const token of parseLinks(text, findExcludedRanges(text))) {
		if (!visibleRanges.some((r) => token.to >= r.from && token.from <= r.to)) continue;
		// Native unresolved links are dimmed only in Live Preview. Links that are being typed are not "broken"
		const unresolved = live && token.closed && !resolveBlindTarget(app, token.target, sourcePath);
		if (live && token.closed && !activeLines.has(state.doc.lineAt(token.from).number)) {
			addRenderedLink(builder, token, unresolved, sourcePath);
		} else {
			addSourceLink(builder, token, unresolved);
		}
	}
	return builder.finish();
}

/** Lines with the cursor matter only in Live Preview. */
function activeKeyOf(state: EditorState, live: boolean): string {
	return live ? Array.from(getActiveLineNumbers(state)).join(',') : '';
}

const linkHighlighter = ViewPlugin.fromClass(
	class {
		decorations: DecorationSet;
		private live: boolean;
		private activeKey: string;

		constructor(view: EditorView) {
			this.live = isLivePreview(view.state);
			this.activeKey = activeKeyOf(view.state, this.live);
			this.decorations = buildDecorations(view);
		}

		update(update: ViewUpdate): void {
			const live = isLivePreview(update.state);
			const activeKey = activeKeyOf(update.state, live);
			if (
				update.docChanged ||
				update.viewportChanged ||
				live !== this.live ||
				activeKey !== this.activeKey ||
				update.transactions.some((tr) => tr.effects.some((e) => e.is(refreshEffect)))
			) {
				this.live = live;
				this.activeKey = activeKey;
				this.decorations = buildDecorations(update.view);
			}
		}
	},
	{
		decorations: (value) => value.decorations,
		eventHandlers: { mousedown: handleBlindMouseDown },
	},
);

/** Live Preview, the cursor is on the line of an embed: the text stays and the content is shown below it. */
function buildEmbedsBelow(state: EditorState): DecorationSet {
	if (!isLivePreview(state)) return Decoration.none;
	const text = state.doc.toString();
	if (!text.includes('!((')) return Decoration.none;

	const active = getActiveLineNumbers(state);
	const sourcePath = getEditorSourcePath(state);
	const builder = new RangeSetBuilder<Decoration>();
	for (const token of parseLinks(text, findExcludedRanges(text))) {
		if (!token.embed || !token.closed) continue;
		const line = state.doc.lineAt(token.from);
		if (!active.has(line.number)) continue;
		const widget = new BlindEmbedWidget(token, sourcePath, true);
		builder.add(line.to, line.to, Decoration.widget({ widget, block: true, side: 1 }));
	}
	return builder.finish();
}

// Block widgets are only allowed in decorations that come from the editor state
const embedsBelow = StateField.define<DecorationSet>({
	create: buildEmbedsBelow,
	update(value, tr) {
		if (tr.docChanged || tr.selection || tr.reconfigured || tr.effects.some((e) => e.is(refreshEffect))) {
			return buildEmbedsBelow(tr.state);
		}
		return value;
	},
	provide: (field) => EditorView.decorations.from(field),
});

export const blindEditorExtension: Extension = [linkHighlighter, embedsBelow];

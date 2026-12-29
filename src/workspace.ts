import type { App, Plugin, TFile, View, WorkspaceRoot } from 'obsidian';

/** Documents of the main window and of all pop-out windows. */
export function allDocuments(app: App): Document[] {
	// Plugins are loaded before the layout: at startup rootSplit is still null, and only the main window exists
	const root = app.workspace.rootSplit as WorkspaceRoot | null;
	if (!root) return [activeDocument];
	const docs = new Set([root.doc]);
	app.workspace.iterateAllLeaves((leaf) => {
		const doc = leaf.view?.containerEl?.ownerDocument;
		if (doc) docs.add(doc);
	});
	return Array.from(docs);
}

/** Runs the setup for every window that is open now or will be opened later. */
export function forEachWindow(plugin: Plugin, setup: (doc: Document, win: Window) => void): void {
	const seen = new WeakSet<Document>();
	const run = (doc: Document) => {
		if (seen.has(doc) || !doc.defaultView) return;
		seen.add(doc);
		setup(doc, doc.defaultView);
	};
	allDocuments(plugin.app).forEach(run);
	plugin.registerEvent(plugin.app.workspace.on('window-open', (win) => run(win.doc)));
}

/** The file of the view that contains the element. */
export function getFileFor(app: App, el: Element): TFile | null {
	let found: TFile | null = null;
	app.workspace.iterateAllLeaves((leaf) => {
		const view = leaf.view as View & { file?: TFile | null };
		if (!found && view?.file && view.containerEl?.contains(el)) found = view.file;
	});
	return found;
}

/** Path of the note that contains the element, or of the active note. */
export function getSourcePathFor(app: App, el: Element): string {
	return (getFileFor(app, el) ?? app.workspace.getActiveFile())?.path ?? '';
}

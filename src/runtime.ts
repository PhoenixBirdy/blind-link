/**
 * The running plugin, for code that Obsidian or CodeMirror creates outside the plugin class
 * (editor widgets, decorations, translations). null while the plugin is disabled.
 */
import type BlindLinkPlugin from './main';

let current: BlindLinkPlugin | null = null;

export function setPlugin(plugin: BlindLinkPlugin | null): void {
	current = plugin;
}

export function getPlugin(): BlindLinkPlugin | null {
	return current;
}

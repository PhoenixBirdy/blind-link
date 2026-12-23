import { getLanguage } from 'obsidian';
import { getPlugin } from '../runtime';
import { en } from './en';
import type { StringKey } from './en';
import { ru } from './ru';

/** Interface language of the plugin: the setting, or the language of Obsidian for "system". */
export function uiLanguage(): 'en' | 'ru' {
	const setting = getPlugin()?.settings?.language ?? 'system';
	const lang = setting === 'system' ? getLanguage() : setting;
	return lang.toLowerCase().startsWith('ru') ? 'ru' : 'en';
}

export function t(key: StringKey, params: Record<string, string | number> = {}): string {
	let str: string = (uiLanguage() === 'ru' ? ru : en)[key];
	for (const [name, value] of Object.entries(params)) str = str.split(`{${name}}`).join(String(value));
	return str;
}

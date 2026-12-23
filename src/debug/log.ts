/** Event log of the property editor. Works only in the development build, the release build has no trace of it. */
const entries: string[] = [];

export function debugLog(message: () => string): void {
	if (!__DEV__) return;
	entries.push(`${String(Date.now() % 1000000).padStart(6, '0')} ${message()}`);
	if (entries.length > 300) entries.shift();
}

export function getDebugLog(): string {
	return entries.join('\n') || 'the log is empty';
}

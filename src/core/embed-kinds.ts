/** Kind of an embed by file extension, as with native ![[...]]. */

export type EmbedKind = 'md' | 'image' | 'audio' | 'video' | 'pdf' | 'canvas' | 'base' | 'file';

const KIND_EXTENSIONS: Record<Exclude<EmbedKind, 'file'>, string[]> = {
	md: ['md'],
	image: ['avif', 'bmp', 'gif', 'jpeg', 'jpg', 'png', 'svg', 'webp'],
	audio: ['flac', 'm4a', 'mp3', 'ogg', 'wav', '3gp'],
	video: ['mkv', 'mov', 'mp4', 'ogv', 'webm'],
	pdf: ['pdf'],
	canvas: ['canvas'],
	base: ['base'],
};

const EXTENSION_KINDS = new Map<string, EmbedKind>();
for (const [kind, extensions] of Object.entries(KIND_EXTENSIONS)) {
	for (const ext of extensions) EXTENSION_KINDS.set(ext, kind as EmbedKind);
}

export function embedKindOf(file: { extension: string } | null, linkPath: string): EmbedKind {
	let ext = file?.extension ?? '';
	if (!ext && linkPath) {
		const m = /\.([A-Za-z0-9]+)$/.exec(linkPath.split('/').pop() ?? '');
		ext = m ? m[1] : 'md'; // no extension means a note
	}
	return EXTENSION_KINDS.get((ext || 'md').toLowerCase()) ?? 'file';
}

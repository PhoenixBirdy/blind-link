/**
 * Debug commands: they copy the state of the interface to the clipboard.
 * They exist only in the development build (npm run dev), the release build does not contain this file.
 */
import { MarkdownView, Notice, apiVersion } from 'obsidian';
import type { App } from 'obsidian';
import { resolveBlindTarget } from '../core/resolver';
import type BlindLinkPlugin from '../main';
import { getSourcePathFor } from '../workspace';
import { getDebugLog } from './log';

const CONTAINER = '.blind-embed-native-container';

interface StyleRule {
	selector: string;
	hover: boolean;
	css: string;
}

/** CSS rules that match the element, :hover rules included. */
function matchingRules(el: Element, propRe: RegExp): StyleRule[] {
	const out: StyleRule[] = [];
	const visit = (rules: CSSRuleList) => {
		for (const rule of Array.from(rules)) {
			if (!('selectorText' in rule)) {
				if ('cssRules' in rule) visit(rule.cssRules as CSSRuleList);
				continue;
			}
			const { selectorText, style } = rule as CSSStyleRule;
			if (!propRe.test(style.cssText)) continue;
			for (const selector of selectorText.split(',').map((part) => part.trim())) {
				const base = selector.replace(/:(hover|focus-within|focus-visible|focus|active)/g, '').trim();
				try {
					if (base && el.matches(base)) out.push({ selector, hover: selector.includes(':hover'), css: style.cssText });
				} catch {
					// The selector is not supported
				}
			}
		}
	};
	for (const sheet of Array.from(activeDocument.styleSheets)) {
		try {
			visit(sheet.cssRules);
		} catch {
			// The style sheet is closed for reading
		}
	}
	return out;
}

function ruleLines(el: Element, propRe: RegExp, limit: number): string[] {
	return matchingRules(el, propRe)
		.slice(0, limit)
		.map((rule) => `    ${rule.hover ? '[HOVER] ' : ''}${rule.selector} { ${rule.css} }`);
}

function nameOf(el: Element): string {
	return [el.tagName.toLowerCase(), ...Array.from(el.classList)].join('.');
}

function parentsOf(el: Element, count: number): Element[] {
	const out: Element[] = [];
	for (let p = el.parentElement; p && out.length < count; p = p.parentElement) out.unshift(p);
	return out;
}

function describe(el: Element, props: string[]): string {
	const style = window.getComputedStyle(el);
	const rect = el.getBoundingClientRect();
	const box = [rect.left, rect.top, rect.width, rect.height].map((n) => Math.round(n)).join(' ');
	return `<${nameOf(el)}> rect ${box}; ` + props.map((p) => `${p}=${style.getPropertyValue(p).trim()}`).join('; ');
}

async function copy(text: string): Promise<void> {
	try {
		await navigator.clipboard.writeText(text);
		new Notice(`Blind: copied ${text.length} characters`);
	} catch {
		console.warn(text);
		new Notice('Blind: the clipboard is not available, see the console');
	}
}

/** The visible part of the active note: in Reading view the hidden editor also stays in the DOM. */
function activeNote(app: App): { mode: string; root: HTMLElement; view: MarkdownView } | null {
	const view = app.workspace.getActiveViewOfType(MarkdownView);
	if (!view) {
		new Notice('Blind: open a note');
		return null;
	}
	const reading = view.getMode() === 'preview';
	const editor = view.containerEl.querySelector<HTMLElement>('.markdown-source-view');
	const live = !!editor?.classList.contains('is-live-preview');
	return {
		mode: reading ? 'reading' : live ? 'live-preview' : 'source',
		root: (reading ? view.containerEl.querySelector<HTMLElement>('.markdown-reading-view') : editor) ?? view.containerEl,
		view,
	};
}

function dumpProperties(app: App): string | null {
	const note = activeNote(app);
	if (!note) return null;
	const blocks = Array.from(note.view.containerEl.querySelectorAll('.metadata-container'));
	return [`mode=${note.mode}; blocks=${blocks.length}`, ...blocks.map((block) => block.outerHTML)].join('\n\n');
}

function dumpSuggestions(): string {
	const props = ['font-size', 'line-height', 'font-weight', 'color', 'padding'];
	const parts = ['item', 'title', 'note', 'highlight'].map((name) => `.suggestion-${name}`);
	const out: string[] = [];
	activeDocument.querySelectorAll('.suggestion-container').forEach((container) => {
		out.push('=== ' + describe(container, props));
		for (const selector of [...parts, '.prompt-instructions']) {
			const el = container.querySelector(selector);
			out.push(el ? describe(el, props) : `${selector}: none`);
		}
		out.push(container.outerHTML.slice(0, 6000));
	});
	return out.join('\n') || 'no open suggestion';
}

function dumpLinkStyles(app: App): string | null {
	const note = activeNote(app);
	if (!note) return null;
	const props = [
		'color',
		'opacity',
		'filter',
		'text-decoration',
		'text-underline-offset',
		'border-bottom',
		'background-color',
		'--link-color',
		'--link-color-hover',
		'--link-unresolved-color',
		'--link-unresolved-opacity',
	];
	const rules = /(color|opacity|filter|decoration|border|background|outline)/i;
	const report = (label: string, el: HTMLElement | undefined) => {
		if (!el) return `=== ${label}: not found`;
		const out = [`=== ${label}`, 'parents: ' + parentsOf(el, 8).map(nameOf).join(' > ')];
		const href = el.getAttribute('data-href');
		if (href && el.classList.contains('blind-link')) {
			for (const source of [el.dataset.blindSource ?? '', getSourcePathFor(app, el), '']) {
				out.push(`resolve from ${JSON.stringify(source)}: ${resolveBlindTarget(app, href, source)?.path ?? 'null'}`);
			}
		}
		for (const node of [el, ...parentsOf(el, 2).reverse()]) {
			out.push(describe(node, props), ...ruleLines(node, rules, 40));
		}
		return out.join('\n');
	};
	const all = (selector: string) => Array.from(note.root.querySelectorAll<HTMLElement>(selector));
	const inEmbed = (el: Element) => !!el.closest('.markdown-embed');
	const native = all('a.internal-link:not(.blind-link)');
	const blind = all('a.blind-link');
	return [
		`mode=${note.mode}`,
		report('EDITOR NATIVE', all('.cm-hmd-internal-link .is-unresolved')[0] ?? all('.cm-hmd-internal-link')[0]),
		report('EDITOR BLIND', all('.blind-link-text.is-unresolved')[0] ?? all('.blind-link-text')[0]),
		report('READING NATIVE', native.find((el) => !inEmbed(el))),
		report('READING BLIND', blind.find((el) => !inEmbed(el))),
		report('READING NATIVE in an embed', native.find(inEmbed)),
		report('READING BLIND in an embed', blind.find(inEmbed)),
	].join('\n\n');
}

function dumpEmbeds(app: App): string | null {
	const note = activeNote(app);
	if (!note) return null;
	const props = [
		'display',
		'position',
		'width',
		'max-width',
		'height',
		'margin',
		'padding',
		'border-left',
		'border-radius',
		'overflow',
		'line-height',
		'white-space',
		'--line-width',
		'--max-width',
		'--embed-padding',
		'--embed-border-start',
		'--folding-offset',
	];
	const rules = /(width|height|margin|padding|border|display|position|overflow|--embed)/i;
	const tree = (el: Element, depth: number, pad: string): string[] => [
		pad + describe(el, props),
		...(depth > 0 ? Array.from(el.children).slice(0, 6).flatMap((c) => tree(c, depth - 1, pad + '  ')) : []),
	];
	// Only the top level: embeds that are not inside other embeds
	const embeds = Array.from(note.root.querySelectorAll<HTMLElement>('.internal-embed')).filter(
		(el) => !el.parentElement?.closest('.markdown-embed'),
	);
	const isBlind = (el: Element) => !!el.closest(CONTAINER);
	const report = (el: HTMLElement) =>
		[
			`=== ${isBlind(el) ? 'BLIND' : 'NATIVE'} src=${JSON.stringify(el.getAttribute('src') ?? '')}`,
			'parents:',
			...parentsOf(el, 4).map((parent) => '  ' + describe(parent, props)),
			'embed:',
			...tree(el, 5, '  '),
			'rules:',
			...ruleLines(el, rules, 25),
			'HTML: ' + el.outerHTML.slice(0, 2500),
		].join('\n');
	const native = embeds.filter((el) => !isBlind(el));
	const blind = embeds.filter(isBlind);
	return [
		`mode=${note.mode}; native=${native.length}; blind=${blind.length}`,
		`body: ${activeDocument.body.className}`,
		...native.slice(0, 3).map(report),
		...blind.slice(0, 3).map(report),
	].join('\n\n');
}

/** Can the element be scrolled? The position is restored after the test. */
function scrollTest(el: Element): string {
	const before = el.scrollTop;
	el.scrollTop = before + 40;
	const down = el.scrollTop - before;
	el.scrollTop = before - 40;
	const up = el.scrollTop - before;
	el.scrollTop = before;
	return `scroll ${before} of ${el.scrollHeight}/${el.clientHeight}, moves +${down} ${up}`;
}

/** PDF embeds, native and blind: size and scrolling of every element between the note and the PDF page. */
function dumpPdf(app: App): string | null {
	const note = activeNote(app);
	if (!note) return null;
	const props = [
		'display',
		'position',
		'top',
		'height',
		'min-height',
		'max-height',
		'overflow-x',
		'overflow-y',
		'pointer-events',
		'flex',
		'contain',
		'box-sizing',
		'padding',
		'border-top-width',
		'line-height',
		'white-space',
	];
	const rules = /(height|overflow|position|display|flex|pointer-events|contain|inset|(^|[ ;])(top|bottom):)/i;
	const line = (el: Element) =>
		`${describe(el, props)}; style="${el.getAttribute('style') ?? ''}"; ${scrollTest(el)}`;

	const report = (embed: HTMLElement) => {
		const blind = !!embed.closest(CONTAINER);
		const out = [`=== ${blind ? 'BLIND' : 'NATIVE'} src=${JSON.stringify(embed.getAttribute('src') ?? '')}`];
		out.push(`<${nameOf(embed)}> attributes: ${embed.getAttributeNames().join(' ')}`);
		out.push('parents:', ...parentsOf(embed, 5).map((el) => '  ' + line(el)));

		const viewer = embed.querySelector('.pdfViewer');
		const inside: Element[] = [];
		for (let el: Element | null = viewer; el && el !== embed; el = el.parentElement) inside.unshift(el);
		out.push('from the embed to the viewer:', '  ' + line(embed));
		for (const el of inside) out.push('  ' + line(el));
		if (!viewer) out.push('  .pdfViewer not found');
		out.push('children: ' + Array.from(embed.children).map(nameOf).join(', '));
		out.push(`pages: ${viewer?.children.length ?? 0}, drawn: ${viewer?.querySelectorAll('canvas').length ?? 0}`);

		// What is under the cursor in the visible middle of the embed, and is the wheel cancelled there
		const rect = embed.getBoundingClientRect();
		const top = Math.max(rect.top, 0);
		const bottom = Math.min(rect.bottom, window.innerHeight);
		const hit = bottom > top ? activeDocument.elementFromPoint(rect.left + rect.width / 2, (top + bottom) / 2) : null;
		out.push(`under the cursor: ${hit ? nameOf(hit) : 'the embed is not on the screen'}`);
		if (hit) {
			out.push('  inside the embed: ' + embed.contains(hit));
			const wheel = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true });
			hit.dispatchEvent(wheel);
			out.push('  wheel cancelled: ' + wheel.defaultPrevented);
		}
		for (const el of [embed, ...inside]) out.push(`rules for ${nameOf(el)}:`, ...ruleLines(el, rules, 30));
		return out.join('\n');
	};

	const embeds = Array.from(note.root.querySelectorAll<HTMLElement>('.pdf-embed'));
	const { plugins } = app as App & { plugins?: { enabledPlugins?: Set<string> } };
	const pdfPlugins = Array.from(plugins?.enabledPlugins ?? []).filter((id) => id.includes('pdf'));
	return [
		`Obsidian ${apiVersion}; mode=${note.mode}; PDF embeds: ${embeds.length}; PDF plugins: ${pdfPlugins.join(', ') || 'none'}`,
		`body: ${activeDocument.body.className}`,
		...embeds.slice(0, 6).map(report),
	].join('\n\n');
}

export function registerDebugCommands(plugin: BlindLinkPlugin): void {
	const { app } = plugin;
	const add = (id: string, name: string, dump: () => string | null) => {
		plugin.addCommand({
			id,
			name: `Debug: ${name}`,
			callback: () => {
				const text = dump();
				if (text !== null) void copy(text);
			},
		});
	};
	add('debug-properties', 'copy properties HTML', () => dumpProperties(app));
	add('debug-property-log', 'copy property editor log', getDebugLog);
	add('debug-link-styles', 'copy link styles', () => dumpLinkStyles(app));
	add('debug-pdf', 'copy PDF embed report', () => dumpPdf(app));
	add('debug-embeds', 'copy embed layout', () => dumpEmbeds(app));
	plugin.addCommand({
		id: 'debug-suggestions',
		name: 'Debug: copy the open suggestion in 8 seconds',
		callback: () => {
			new Notice('Blind: open a suggestion, it will be copied in 8 seconds', 8000);
			window.setTimeout(() => void copy(dumpSuggestions()), 8000);
		},
	});
}

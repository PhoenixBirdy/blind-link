/** Fold arrows for headings and nested lists inside blind embeds. */
import { setIcon } from 'obsidian';

function addIndicator(owner: HTMLElement, onToggle: (collapsed: boolean) => void): void {
	const indicator = createDiv({ cls: 'collapse-indicator collapse-icon' });
	setIcon(indicator, 'chevron-right');
	owner.prepend(indicator);
	indicator.addEventListener('click', (e) => {
		e.preventDefault();
		e.stopPropagation();
		const collapsed = owner.classList.toggle('is-collapsed');
		indicator.classList.toggle('is-collapsed', collapsed);
		onToggle(collapsed);
	});
}

function setCollapsed(el: Element, collapsed: boolean): void {
	(el as HTMLElement).setCssStyles({ display: collapsed ? 'none' : '' });
}

function headingLevel(el: Element): number {
	return /^H[1-6]$/.test(el.tagName) ? Number(el.tagName[1]) : 0;
}

/** Safe to call many times: arrows are added once. */
export function applyFolding(embedEl: HTMLElement): void {
	embedEl.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6').forEach((heading) => {
		if (heading.querySelector('.collapse-indicator')) return;
		addIndicator(heading, (collapsed) => {
			const level = headingLevel(heading);
			for (let next = heading.nextElementSibling; next; next = next.nextElementSibling) {
				const nextLevel = headingLevel(next);
				if (nextLevel && nextLevel <= level) break;
				setCollapsed(next, collapsed);
			}
		});
	});

	embedEl.querySelectorAll<HTMLElement>('li').forEach((li) => {
		const childList = li.querySelector(':scope > ul, :scope > ol');
		if (!childList || li.querySelector(':scope > .collapse-indicator')) return;
		li.classList.add('has-blind-nested');
		addIndicator(li, (collapsed) => setCollapsed(childList, collapsed));
	});
}

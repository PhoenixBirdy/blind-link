export const LINE_STYLES = ['none', 'solid', 'dashed', 'dotted'] as const;
export type LineStyle = (typeof LINE_STYLES)[number];

export interface BlindLinkSettings {
	language: 'system' | 'en' | 'ru';
	/** native: the link color of the theme. */
	linkColorMode: 'native' | 'custom';
	/** #rrggbb. Empty until "Custom" is chosen for the first time: then the current native color is taken. */
	linkColor: string;
	underlineStyle: LineStyle;
	/** false: the underline appears only on hover. */
	underlineAlways: boolean;
	ribbonIcon: boolean;
	/** Side line of !((...)). link: the same as underlineStyle. */
	embedLineStyle: 'link' | LineStyle;
}

export const DEFAULT_SETTINGS: BlindLinkSettings = {
	language: 'system',
	linkColorMode: 'native',
	linkColor: '',
	underlineStyle: 'dashed',
	underlineAlways: false,
	ribbonIcon: false,
	embedLineStyle: 'link',
};

/** The settings under `markdownHoverToc`, shared by the extension (which reads them) and the preview (which uses them). */
export interface Config {
	jumpListShortcut: string;
	jumpBackShortcut: string;
	jumpForwardShortcut: string;
	'panel.side': 'left' | 'right';
	'panel.width': number;
	'panel.maxLevel': number;
	'panel.pinned': boolean;
	'panel.markers': boolean;
}

/** Keep in step with package.json; a unit test compares the two. */
export const defaultConfig: Config = {
	jumpListShortcut: 'mod+shift+o',
	jumpBackShortcut: 'alt+left',
	jumpForwardShortcut: 'alt+right',
	'panel.side': 'left',
	'panel.width': 320,
	'panel.maxLevel': 6,
	'panel.pinned': false,
	'panel.markers': true,
};

/** Settings are typed by hand, so replace anything unusable with its default. */
export function parseConfig(json: string | undefined): Config {
	let raw: Record<string, unknown> = {};
	try {
		raw = Object(JSON.parse(json ?? '{}'));
	} catch {
		// Use the defaults.
	}
	const config = { ...defaultConfig, ...Object.fromEntries(Object.entries(defaultConfig)
		.filter(([key, value]) => typeof raw[key] === typeof value)
		.map(([key]) => [key, raw[key]])) } as Config;
	config['panel.side'] = config['panel.side'] === 'right' ? 'right' : 'left';
	config['panel.width'] = clamp(config['panel.width'], 160, 800);
	config['panel.maxLevel'] = clamp(Math.round(config['panel.maxLevel']), 1, 6);
	return config;
}

function clamp(value: number, min: number, max: number) {
	return Math.min(Math.max(value, min), max);
}

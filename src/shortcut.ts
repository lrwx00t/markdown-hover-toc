export interface Shortcut {
	readonly ctrl: boolean;
	readonly meta: boolean;
	readonly alt: boolean;
	readonly shift: boolean;
	readonly key: string;
}

type KeyPress = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

const namedKeys: Record<string, string> = {
	left: 'arrowleft', right: 'arrowright', up: 'arrowup', down: 'arrowdown', backspace: 'backspace',
};

/** Returns `undefined` when the shortcut is turned off. Invalid text falls back to the default. */
export function parseShortcut(text: string, fallback: string, isMac: boolean): Shortcut | undefined {
	if (!text.trim()) {
		return undefined;
	}
	return tryParse(text, isMac) ?? tryParse(fallback, isMac);
}

function tryParse(text: string, isMac: boolean): Shortcut | undefined {
	const parts = text.toLowerCase().split('+').map(part => part.trim());
	const lastPart = parts.pop()!;
	const key = Object.hasOwn(namedKeys, lastPart) ? namedKeys[lastPart] : lastPart;
	const shortcut = { ctrl: false, meta: false, alt: false, shift: false, key };
	for (const part of parts) {
		switch (part) {
			case 'mod': shortcut[isMac ? 'meta' : 'ctrl'] = true; break;
			case 'cmd': shortcut.meta = true; break;
			case 'ctrl': shortcut.ctrl = true; break;
			case 'alt': shortcut.alt = true; break;
			case 'shift': shortcut.shift = true; break;
			default: return undefined;
		}
	}
	const isFunctionKey = /^f([1-9]|1[0-2])$/.test(key);
	const hasModifier = shortcut.ctrl || shortcut.meta || shortcut.alt;
	return isFunctionKey || ((key.length === 1 || key !== lastPart || key === 'backspace') && hasModifier) ? shortcut : undefined;
}

export function matchesShortcut(event: KeyPress, shortcut: Shortcut): boolean {
	if (event.ctrlKey !== shortcut.ctrl || event.metaKey !== shortcut.meta
		|| event.altKey !== shortcut.alt || event.shiftKey !== shortcut.shift) {
		return false;
	}
	if (event.key.toLowerCase() === shortcut.key) {
		return true;
	}
	// Alt, Shift or a non-Latin layout can turn the key into another character ("ø", "!", "щ"), so use the
	// physical key then. Never do that for a Latin character: on Dvorak it would match a different letter.
	if (/^[a-z0-9]$/i.test(event.key)) {
		return false;
	}
	return event.code === `Key${shortcut.key.toUpperCase()}` || event.code === `Digit${shortcut.key}`;
}

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchesShortcut, parseShortcut as parse } from '../../src/shortcut.ts';

const parseShortcut = (text: string, isMac: boolean) => parse(text, 'mod+shift+o', isMac);

const press = (key: string, code: string, modifiers = '') => ({
	key, code,
	ctrlKey: modifiers.includes('c'), metaKey: modifiers.includes('m'),
	altKey: modifiers.includes('a'), shiftKey: modifiers.includes('s'),
});

test('mod is Cmd on macOS and Ctrl elsewhere', () => {
	const mac = parseShortcut('mod+shift+o', true)!;
	const other = parseShortcut('mod+shift+o', false)!;
	assert.ok(matchesShortcut(press('O', 'KeyO', 'ms'), mac));
	assert.ok(!matchesShortcut(press('O', 'KeyO', 'cs'), mac));
	assert.ok(matchesShortcut(press('O', 'KeyO', 'cs'), other));
	assert.ok(!matchesShortcut(press('o', 'KeyO', 'c'), other), 'needs Shift');
	assert.ok(!matchesShortcut(press('O', 'KeyO', 'csa'), other), 'extra modifier');
});

test('an empty shortcut turns it off and an invalid one uses the default', () => {
	assert.equal(parseShortcut('  ', true), undefined);
	const fallback = parseShortcut('mod+shift+o', true);
	for (const invalid of ['o', 'shift+o', 'hyper+o', 'ctrl+', 'ctrl+foo']) {
		assert.deepEqual(parseShortcut(invalid, true), fallback, invalid);
	}
	assert.equal(parseShortcut('F2', true)?.key, 'f2');
});

test('matches the physical key when the character differs', () => {
	assert.ok(matchesShortcut(press('ø', 'KeyO', 'a'), parseShortcut('alt+o', true)!));
	assert.ok(matchesShortcut(press('Щ', 'KeyO', 'ms'), parseShortcut('mod+shift+o', true)!));
	assert.ok(matchesShortcut(press('!', 'Digit1', 'cs'), parseShortcut('ctrl+shift+1', true)!));
	assert.ok(!matchesShortcut(press('R', 'KeyO', 'ms'), parseShortcut('mod+shift+o', true)!), 'Dvorak R');
});

test('supports arrow keys and Backspace by name', () => {
	const left = parseShortcut('alt+left', false)!;
	assert.ok(matchesShortcut(press('ArrowLeft', 'ArrowLeft', 'a'), left));
	assert.ok(!matchesShortcut(press('ArrowLeft', 'ArrowLeft'), left));
	assert.ok(matchesShortcut(press('Backspace', 'Backspace', 'm'), parseShortcut('cmd+backspace', true)!));
	assert.equal(parseShortcut('left', false)?.key, 'o', 'needs a modifier');
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createController } from '../../src/preview/controller.ts';
import { createPreview } from './helpers.ts';

const source = '# One\n## Setup\n# Two\n## Setup\n## Usage';
const shortcut = { ctrlKey: true, shiftKey: true, code: 'KeyO' }; // jsdom does not report macOS

function start(markdown = source, config?: object) {
	const preview = createPreview(markdown, config);
	return { ...preview, controller: createController(preview.window) };
}

function openJumpList(preview: ReturnType<typeof start>) {
	return preview.press('O', shortcut);
}

const isJumpListOpen = ({ document }: ReturnType<typeof start>) => !document.querySelector<HTMLElement>('.mht-jump')!.hidden;
const selected = ({ texts }: ReturnType<typeof start>) => texts('.mht-options [aria-selected]');

test('the shortcut opens the list and never reaches VS Code', () => {
	const preview = start();
	let forwarded = 0;
	preview.window.addEventListener('keydown', () => forwarded++);
	const event = openJumpList(preview);
	assert.ok(isJumpListOpen(preview));
	assert.ok(event.defaultPrevented);
	assert.equal(forwarded, 0);
	assert.equal(preview.document.activeElement?.className, 'mht-input');
	assert.deepEqual(preview.texts('.mht-options .mht-label'), ['One', 'Setup', 'Two', 'Setup', 'Usage']);
	assert.deepEqual(preview.texts('.mht-options .mht-parent'), ['One', 'Two', 'Two']);
});

test('filters, moves with the arrow keys, wraps around and jumps with Enter', () => {
	const preview = start();
	openJumpList(preview);
	preview.type('setup');
	assert.deepEqual(selected(preview), ['SetupOne']);
	preview.press('ArrowDown');
	assert.deepEqual(selected(preview), ['SetupTwo']);
	preview.press('ArrowDown');
	assert.deepEqual(selected(preview), ['SetupOne']);
	preview.press('ArrowUp');
	preview.press('Enter');
	assert.ok(!isJumpListOpen(preview));
	assert.equal(preview.scrolledTo.at(-1), preview.document.querySelectorAll('h2')[1]);
	assert.deepEqual(preview.scrolledBack, []);
});

test('the page follows the selection, and Escape returns to the start', () => {
	const preview = start();
	openJumpList(preview);
	assert.deepEqual(preview.scrolledTo, [], 'opening the list does not scroll');
	preview.type('usage');
	preview.type('setup');
	preview.press('ArrowDown');
	const [setup, secondSetup, usage] = preview.document.querySelectorAll('h2');
	assert.deepEqual(preview.scrolledTo, [usage, setup, secondSetup]);
	preview.press('Escape');
	assert.ok(!isJumpListOpen(preview));
	assert.equal(preview.scrolledBack.length, 1);
	assert.ok(!preview.press('ArrowLeft', { altKey: true }).defaultPrevented, 'a cancelled jump leaves nothing to go back to');

	openJumpList(preview);
	assert.equal(preview.texts('.mht-options .mht-item').length, 5, 'the old filter is gone');
	preview.press('Escape');
	assert.equal(preview.scrolledBack.length, 1, 'nothing to return from');
});

test('clearing the filter returns to the start and lists everything', () => {
	const preview = start();
	openJumpList(preview);
	preview.type('usage');
	preview.type('');
	assert.equal(preview.scrolledBack.length, 1);
	assert.equal(preview.texts('.mht-options .mht-item').length, 5);
});

test('jump back retraces the jumps and then leaves the key to VS Code', () => {
	const preview = start();
	const back = () => preview.press('ArrowLeft', { altKey: true });
	assert.ok(!back().defaultPrevented);
	preview.moveMouse(5);
	preview.document.querySelectorAll<HTMLElement>('.mht-panel .mht-item')[2].click();
	openJumpList(preview);
	preview.type('usage');
	assert.ok(!back().defaultPrevented, 'moves the text cursor while the list is open');
	preview.press('Enter');
	assert.ok(back().defaultPrevented);
	assert.ok(back().defaultPrevented);
	assert.equal(preview.scrolledBack.length, 2);
	assert.ok(!back().defaultPrevented);
});

test('back and forward retrace jumps, by key and by button, until a new jump', () => {
	const preview = start();
	const { document } = preview;
	const item = (index: number) => document.querySelectorAll<HTMLElement>('.mht-panel .mht-item')[index];
	const back = document.querySelector<HTMLButtonElement>('.mht-back')!;
	const forward = document.querySelector<HTMLButtonElement>('.mht-forward')!;
	const current = () => preview.texts('.mht-panel [aria-current]')[0];
	preview.moveMouse(5);
	assert.ok(back.disabled && forward.disabled);
	assert.ok(!preview.press('ArrowRight', { altKey: true }).defaultPrevented);

	item(2).click();
	item(4).click();
	assert.ok(!back.disabled && forward.disabled);
	back.click();
	assert.equal(current(), 'Two', 'marks the earlier target');
	assert.ok(!back.disabled && !forward.disabled);
	assert.ok(preview.press('ArrowRight', { altKey: true }).defaultPrevented);
	assert.ok(forward.disabled);

	back.click();
	item(0).click();
	assert.ok(forward.disabled, 'a new jump drops the way forward');
	back.click();
	back.click();
	assert.ok(back.disabled);
});

test('Enter does nothing when no heading matches', () => {
	const preview = start();
	openJumpList(preview);
	preview.type('nothing like this');
	assert.deepEqual(preview.texts('.mht-options'), ['No matching headings']);
	preview.press('ArrowDown');
	preview.press('Enter');
	assert.ok(isJumpListOpen(preview));
	assert.deepEqual(preview.scrolledTo, []);
});

test('typing stays in the list but VS Code shortcuts pass through', () => {
	const preview = start();
	const forwarded: string[] = [];
	preview.window.addEventListener('keydown', event => forwarded.push(event.key));
	openJumpList(preview);
	preview.press('a');
	preview.press('v', { ctrlKey: true });
	assert.deepEqual(forwarded, ['v']);
});

test('an edit refreshes the open list and keeps the filter and selection', () => {
	const preview = start();
	openJumpList(preview);
	preview.type('u');
	preview.edit('# Unrelated\n## Usage\n## Summary\n## Other');
	assert.deepEqual(preview.texts('.mht-options .mht-label'), ['Unrelated', 'Usage', 'Summary']);
	// Patch in place, as morphdom does, so that the selected element survives.
	preview.press('ArrowDown');
	assert.deepEqual(selected(preview), ['UsageUnrelated']);
	preview.document.querySelector('h1')!.insertAdjacentHTML('beforebegin', '<h1>Under</h1>');
	preview.window.dispatchEvent(new preview.window.CustomEvent('vscode.markdown.updateContent'));
	assert.deepEqual(selected(preview), ['UsageUnrelated']);
	assert.equal(preview.texts('.mht-options .mht-label').length, 4);
});

test('the hover panel opens at the left edge, follows edits and jumps on click', () => {
	const preview = start();
	const panel = preview.document.querySelector('.mht-panel')!;
	preview.moveMouse(200);
	assert.ok(!panel.classList.contains('mht-open'));
	preview.moveMouse(5);
	assert.ok(panel.classList.contains('mht-open'));
	assert.deepEqual(preview.texts('.mht-panel .mht-item'), ['One', 'Setup', 'Two', 'Setup', 'Usage']);
	preview.edit('# New\n## Edited');
	assert.deepEqual(preview.texts('.mht-panel .mht-item'), ['New', 'Edited']);
	preview.document.querySelectorAll<HTMLElement>('.mht-panel .mht-item')[1].click();
	assert.deepEqual(preview.scrolledTo, [preview.document.querySelector('h2')]);
	assert.deepEqual(preview.texts('.mht-panel [aria-current]'), ['Edited']);
});

test('the hover panel hides after the mouse leaves, unless it comes back', async () => {
	const preview = start();
	const panel = preview.document.querySelector('.mht-panel')!;
	const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
	preview.moveMouse(5);
	preview.moveMouse(500);
	preview.moveMouse(100, panel);
	await wait(300);
	assert.ok(panel.classList.contains('mht-open'));
	preview.document.documentElement.dispatchEvent(new preview.window.MouseEvent('mouseleave'));
	await wait(300);
	assert.ok(!panel.classList.contains('mht-open'));
});

test('a document without headings says so in both views', () => {
	const preview = start('just text');
	preview.moveMouse(5);
	assert.deepEqual(preview.texts('.mht-list'), ['No headings']);
	openJumpList(preview);
	assert.deepEqual(preview.texts('.mht-options'), ['No headings']);
});

test('jumping into collapsed sections opens them', () => {
	const preview = start('<details><details>\n\n# Inner\n\n</details></details>');
	const open = () => preview.document.querySelectorAll('details[open]').length;
	openJumpList(preview);
	preview.type('inner');
	assert.equal(open(), 2);
	preview.press('Escape');
	assert.equal(open(), 0, 'cancelling closes them again');
	openJumpList(preview);
	preview.press('Enter');
	assert.equal(open(), 2);
});

test('clicks in the UI do not reach the preview, which opens the editor on a double-click', () => {
	const preview = start();
	let clicks = 0;
	preview.document.addEventListener('dblclick', () => clicks++);
	preview.document.querySelector('.mht-panel')!.dispatchEvent(new preview.window.MouseEvent('dblclick', { bubbles: true }));
	assert.equal(clicks, 0);
});

test('disposing removes the UI and every listener', () => {
	const preview = start();
	preview.controller.dispose();
	const second = createController(preview.window);
	assert.equal(preview.document.querySelectorAll('.mht-root').length, 1);
	openJumpList(preview);
	assert.ok(isJumpListOpen(preview));
	second.dispose();
	assert.ok(!preview.press('O', shortcut).defaultPrevented);
	assert.equal(preview.document.querySelectorAll('.mht-root').length, 0);
});

test('uses the configured shortcuts, and none when they are empty', () => {
	const preview = start(source, { jumpListShortcut: 'alt+j', jumpBackShortcut: '' });
	assert.ok(!openJumpList(preview).defaultPrevented);
	preview.press('j', { altKey: true });
	assert.ok(isJumpListOpen(preview));
	preview.press('Enter');
	assert.ok(!preview.press('ArrowLeft', { altKey: true }).defaultPrevented);
	assert.ok(!openJumpList(start(source, { jumpListShortcut: '' })).defaultPrevented);
});

test('waits for the document when the script runs before it is on the page', async () => {
	const preview = createPreview(source);
	const body = preview.body();
	body.remove();
	createController(preview.window);
	assert.equal(preview.texts('.mht-markers > div').length, 0);
	preview.document.body.append(body);
	await new Promise(resolve => setTimeout(resolve));
	assert.equal(preview.texts('.mht-markers > div').length, 5);
});

test('shows a mark per heading, and none while the panel is open or when turned off', () => {
	const preview = start();
	const markers = preview.document.querySelector<HTMLElement>('.mht-markers')!;
	assert.equal(markers.children.length, 5);
	preview.moveMouse(5);
	assert.ok(markers.hidden);
	assert.equal(start(source, { 'panel.markers': false }).texts('.mht-markers > div').length, 0);
});

test('applies the panel side, width and deepest level', () => {
	const preview = start(source, { 'panel.side': 'right', 'panel.width': 400, 'panel.maxLevel': 1 });
	const html = preview.document.documentElement;
	const panel = preview.document.querySelector('.mht-panel')!;
	Object.defineProperty(html, 'clientWidth', { value: 1000 });
	preview.moveMouse(5);
	assert.ok(!panel.classList.contains('mht-open'));
	preview.moveMouse(995);
	assert.ok(panel.classList.contains('mht-open'));
	assert.equal(html.style.getPropertyValue('--mht-width'), '400px');
	assert.deepEqual(preview.texts('.mht-panel .mht-item'), ['One', 'Two']);
	openJumpList(preview);
	assert.equal(preview.texts('.mht-options .mht-item').length, 5, 'the jump list keeps every heading');
});

test('a pinned panel stays open, survives a reload and gives way to a changed setting', () => {
	const preview = start();
	const { document, window } = preview;
	const isPinned = () => document.documentElement.classList.contains('mht-pinned');
	const isOpen = () => document.querySelector('.mht-panel')!.classList.contains('mht-open');
	preview.moveMouse(5);
	document.querySelector<HTMLElement>('.mht-pin')!.click();
	document.documentElement.dispatchEvent(new window.MouseEvent('mouseleave'));
	openJumpList(preview);
	preview.press('Escape');
	assert.ok(isPinned() && isOpen());

	preview.controller.dispose();
	assert.ok(!isPinned());
	const second = createController(window);
	assert.ok(isPinned() && isOpen());

	(window as { innerWidth: number }).innerWidth = 500;
	window.dispatchEvent(new window.Event('resize'));
	assert.ok(!isPinned() && !isOpen(), 'too narrow for the text next to it');
	(window as { innerWidth: number }).innerWidth = 1000;
	window.dispatchEvent(new window.Event('resize'));
	assert.ok(isPinned());

	document.querySelector<HTMLElement>('.mht-pin')!.click();
	assert.ok(!isPinned());
	second.dispose();
	preview.body().insertAdjacentHTML('beforeend', `<div class="mht-config" data-config='{"panel.pinned":true}'></div>`);
	createController(window);
	assert.ok(isPinned(), 'the setting changed after the button was used');
});

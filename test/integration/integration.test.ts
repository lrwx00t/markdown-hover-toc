// Drives real VS Code instances with real key presses and mouse moves. Each scenario has its own instance and a
// throwaway profile, so they run in parallel and never touch the VS Code you use.
//
//   MHT_VSCODE_VERSION  version to download and test (default: stable)
//   MHT_VSIX            test this packaged extension instead of the working tree
import { downloadAndUnzipVSCode, resolveCliArgsFromVSCodeExecutablePath } from '@vscode/test-electron';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { _electron, type ElectronApplication, type Frame, type Page } from 'playwright-core';

type Kind = 'editor' | 'preview' | 'custom';

const root = fileURLToPath(new URL('../..', import.meta.url));
const vsix = process.env.MHT_VSIX && resolve(process.env.MHT_VSIX);
const executablePath = await downloadAndUnzipVSCode({
	version: process.env.MHT_VSCODE_VERSION ?? 'stable',
	cachePath: join(root, '.vscode-test'),
});
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const env = Object.fromEntries(Object.entries(process.env)
	.filter(([key]) => key !== 'ELECTRON_RUN_AS_NODE' && !key.startsWith('VSCODE_'))) as Record<string, string>;

interface Instance {
	app: ElectronApplication;
	page: Page;
	doc: string;
	settings: string;
	report: string;
}

async function withVSCode(kind: Kind, run: (instance: Instance) => Promise<void>) {
	const dir = mkdtempSync(join(tmpdir(), 'mht-'));
	const workspace = join(dir, 'workspace');
	const profile = join(dir, 'profile');
	const extensions = join(dir, 'extensions');
	const doc = join(workspace, 'sample.md');
	const settings = join(profile, 'User', 'settings.json');
	const report = join(dir, 'report.json');
	mkdirSync(workspace);
	mkdirSync(join(profile, 'User'), { recursive: true });
	copyFileSync(join(root, 'sample.md'), doc);
	writeFileSync(settings, '{}');

	const profileArgs = [`--user-data-dir=${profile}`, `--extensions-dir=${extensions}`];
	const developmentPaths = [join(root, 'test/integration/driver-extension')];
	if (vsix) {
		const [cli, ...cliArgs] = resolveCliArgsFromVSCodeExecutablePath(executablePath, { reuseMachineInstall: true });
		execFileSync(cli, [...cliArgs, ...profileArgs, '--install-extension', vsix], { env, stdio: 'pipe' });
	} else {
		developmentPaths.push(root);
	}

	const app = await _electron.launch({
		executablePath,
		env: { ...env, MHT_KIND: kind, MHT_DOC: doc, MHT_REPORT: report, MHT_ID: `${manifest.publisher}.${manifest.name}` },
		args: [
			...profileArgs,
			...developmentPaths.map(path => `--extensionDevelopmentPath=${path}`),
			'--disable-workspace-trust', '--skip-welcome', '--skip-release-notes', '--disable-updates',
			'--disable-telemetry', '--use-inmemory-secretstorage',
			// Containers and CI machines often lack what Chromium's sandbox needs.
			...(process.platform === 'linux' ? ['--no-sandbox'] : []),
			workspace,
		],
	});
	try {
		const page = await app.firstWindow();
		await until('the driver extension to finish', () => existsSync(report));
		await run({ app, page, doc, settings, report });
	} finally {
		await app.close();
		rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
	}
}

async function until<T>(what: string, check: () => T | Promise<T>, timeout = 20_000): Promise<NonNullable<T>> {
	const deadline = Date.now() + timeout;
	let lastError: unknown;
	while (Date.now() < deadline) {
		try {
			const result = await check();
			if (result) {
				return result as NonNullable<T>;
			}
		} catch (error) {
			lastError = error; // the frame may be navigating
		}
		await new Promise(done => setTimeout(done, 50));
	}
	throw new Error(`Timed out waiting for ${what}`, { cause: lastError });
}

/** The prefix shown in VS Code's own picker, or undefined when it is closed. "@" is Go to Symbol in Editor. */
function quickInput(page: Page) {
	return page.evaluate(() => {
		const widget = document.querySelector<HTMLElement>('.quick-input-widget');
		return widget && widget.style.display !== 'none' ? widget.querySelector('input')?.value : undefined;
	});
}

function findPreview(page: Page): Promise<Frame> {
	return until('the preview with our script', async () => {
		for (const frame of page.frames()) {
			if (await frame.evaluate(() => !!document.querySelector('.markdown-body h1') && !!document.querySelector('.mht-root')).catch(() => false)) {
				return frame;
			}
		}
		return undefined;
	});
}

const headingTop = (frame: Frame, text: string) => frame.evaluate(text => {
	const heading = Array.from(document.querySelectorAll('.markdown-body :is(h1,h2,h3)')).find(h => h.textContent!.trim() === text)!;
	return heading.getBoundingClientRect().top;
}, text);

const isJumpListOpen = (frame: Frame) => frame.evaluate(() =>
	!document.querySelector<HTMLElement>('.mht-jump')!.hidden && document.activeElement?.className === 'mht-input');

const isPanelOpen = (frame: Frame) => frame.evaluate(() => {
	const panel = document.querySelector('.mht-panel')!;
	return getComputedStyle(panel).visibility === 'visible' && panel.getBoundingClientRect().left === 0;
});

const isPanelHidden = (frame: Frame) => frame.evaluate(() =>
	getComputedStyle(document.querySelector('.mht-panel')!).visibility === 'hidden');

function assertLoaded({ report }: Instance) {
	const result = JSON.parse(readFileSync(report, 'utf8'));
	assert.equal(result.error, undefined);
	assert.ok(result.found && result.active, 'the extension is installed and active');
	return result as { vscode: string; viewType?: string };
}

async function testPreview(instance: Instance, viewType: string) {
	const { page, doc, settings } = instance;
	assert.equal(assertLoaded(instance).viewType, viewType);
	let frame = await findPreview(page);
	// VS Code focuses a new preview by itself, but only in the foreground window. These instances run side by side.
	await frame.locator('.markdown-body h1').first().click();
	await frame.evaluate(() => { (window as any).samePage = true; });

	// Shortcut: opens our list and not VS Code's, never both.
	await page.keyboard.press(`${mod}+Shift+O`);
	await until('the jump list', () => isJumpListOpen(frame));
	await page.keyboard.type('fille');
	await until('the filtered list', () => frame.evaluate(() => document.querySelectorAll('.mht-options .mht-item').length === 1));
	assert.equal(await quickInput(page), undefined, 'VS Code\'s own picker stays closed');

	// The page follows the selection. Escape closes the list and returns to the start. Then filter again and jump.
	const isAt = async (text: string) => Math.abs(await headingTop(frame, text)) < 2;
	const scrollTop = () => frame.evaluate(() => scrollY);
	await until('the page to preview the match', () => isAt('Filler'));
	await page.keyboard.press('Escape');
	await until('the jump list to close', async () => !await isJumpListOpen(frame));
	assert.ok(await scrollTop() < 5);
	await page.keyboard.press(`${mod}+Shift+O`);
	await until('the jump list again', () => isJumpListOpen(frame));
	await page.keyboard.type('section 1');
	await page.keyboard.press('ArrowDown'); // Section 1 -> Section 10
	await page.keyboard.press('Enter');
	await until('the jump to Section 10', () => isAt('Section 10'));
	assert.equal(await isJumpListOpen(frame), false);

	// Back and forward by key, then back once more.
	await page.keyboard.press('Alt+ArrowLeft');
	await until('the way back', async () => await scrollTop() < 5);
	await page.keyboard.press('Alt+ArrowRight');
	await until('the way forward', () => isAt('Section 10'));
	await page.keyboard.press('Alt+ArrowLeft');
	await until('the way back again', async () => await scrollTop() < 5);
	await page.keyboard.press(`${mod}+Shift+O`);
	await until('the jump list once more', () => isJumpListOpen(frame));
	await page.keyboard.type('section 10');
	await page.keyboard.press('Enter');
	await until('Section 10 again', () => isAt('Section 10'));
	assert.deepEqual(await frame.evaluate(() => {
		const markers = Array.from(document.querySelectorAll('.mht-markers > div'));
		return [markers.length === document.querySelectorAll('.mht-list .mht-item').length, markers.filter(marker => marker.hasAttribute('aria-current')).length];
	}), [true, 1]);

	// Hover panel: opens at the left edge with the current section marked.
	const box = (await (await (await frame.parentFrame()!.frameElement()).boundingBox()))!;
	const middle = box.y + box.height / 2;
	await page.mouse.move(box.x + 300, middle);
	await page.mouse.move(box.x + 6, middle, { steps: 5 });
	await until('the hover panel', () => isPanelOpen(frame));
	const marked = () => frame.evaluate(() => document.querySelector('.mht-panel [aria-current]')?.textContent);
	assert.equal(await marked(), 'Section 10');

	// Clicking scrolls, scrolling moves the mark, and leaving hides the panel.
	await frame.locator('.mht-panel .mht-item', { hasText: 'Section 3' }).click();
	await until('the jump to Section 3', () => isAt('Section 3'));
	assert.equal(await marked(), 'Section 3');
	await frame.locator('.mht-back').click();
	await until('the back button', async () => await isAt('Section 10') && await marked() === 'Section 10');
	await frame.locator('.mht-forward').click();
	await until('the forward button', async () => await isAt('Section 3') && await marked() === 'Section 3');
	await frame.evaluate(() => scrollBy(0, innerHeight * 2));
	await until('the mark to follow scrolling', async () => !['Section 3', undefined].includes(await marked()));

	// An edit refreshes the open panel in place.
	writeFileSync(doc, readFileSync(doc, 'utf8').replace('## Getting started', '## Freshly renamed'));
	await until('the edited heading', () => frame.evaluate(() =>
		Array.from(document.querySelectorAll('.mht-panel .mht-item'), item => item.textContent).includes('Freshly renamed')));
	assert.deepEqual(await frame.evaluate(() => [(window as any).samePage, document.querySelectorAll('.mht-root').length]), [true, 1]);
	await page.mouse.move(box.x + box.width - 60, middle, { steps: 5 });
	await until('the hover panel to hide', () => isPanelHidden(frame));

	// A pinned panel stays open and moves the text aside.
	const pinned = () => frame.evaluate(() => {
		const panel = document.querySelector('.mht-panel')!.getBoundingClientRect();
		const text = document.querySelector('.markdown-body')!.getBoundingClientRect();
		const isBeside = panel.left === 0 ? text.left >= panel.right : text.right <= panel.left;
		return document.documentElement.classList.contains('mht-pinned') && isBeside ? { left: panel.left, width: panel.width } : undefined;
	});
	await page.mouse.move(box.x + 6, middle, { steps: 5 });
	await until('the hover panel again', () => isPanelOpen(frame));
	await frame.locator('.mht-pin').click();
	await page.mouse.move(box.x + box.width - 60, middle, { steps: 5 });
	await new Promise(done => setTimeout(done, 500));
	assert.ok(await isPanelOpen(frame));
	assert.deepEqual(await pinned(), { left: 0, width: 320 });

	// Changing settings reloads the preview. The pin survives, and the old shortcut goes back to VS Code.
	writeFileSync(settings, JSON.stringify({
		'markdownHoverToc.jumpListShortcut': 'ctrl+alt+j',
		'markdownHoverToc.panel.side': 'right',
		'markdownHoverToc.panel.width': 250,
	}));
	await until('the preview to pick up the setting', async () => {
		frame = await findPreview(page);
		return frame.evaluate(() => document.querySelector<HTMLElement>('.mht-config')?.dataset.config?.includes('ctrl+alt+j'));
	});
	assert.equal(await frame.evaluate(() => document.querySelectorAll('.mht-root').length), 1);
	const panel = await until('the pinned panel on the right', async () => await pinned());
	assert.ok(panel.left > 0 && panel.width === 250);
	await frame.locator('.markdown-body h1').first().click();
	await page.keyboard.press('Control+Alt+J');
	await until('the jump list with the new shortcut', () => isJumpListOpen(frame));
	await page.keyboard.press('Escape');
	await page.keyboard.press(`${mod}+Shift+O`);
	await until('VS Code\'s own picker', async () => await quickInput(page) === '@');
	assert.equal(await isJumpListOpen(frame), false);
}

describe('VS Code', { concurrency: true, timeout: 120_000 }, () => {
	test('text editor: the extension loads and the shortcut keeps its built-in behavior', () => withVSCode('editor', async instance => {
		const { page } = instance;
		console.log(`VS Code ${assertLoaded(instance).vscode}${vsix ? `, ${vsix}` : ''}`);
		await page.locator('.monaco-editor .view-line').first().click();
		await page.keyboard.press(`${mod}+Shift+O`);
		await until('the built-in symbol picker', async () => await quickInput(page) === '@');
		await until('its headings', () => page.locator('.quick-input-widget .monaco-list-row', { hasText: 'Getting started' }).count());
	}));

	test('Open Preview: jump list, hover panel, edits and custom shortcut', () => withVSCode('preview', instance => testPreview(instance, 'mainThreadWebview-markdown.preview')));

	test('Reopen Editor With: jump list, hover panel, edits and custom shortcut', () => withVSCode('custom', instance => testPreview(instance, 'vscode.markdown.preview.editor')));
});

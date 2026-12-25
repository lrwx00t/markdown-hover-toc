import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import markdownIt from 'markdown-it';

// Same options as VS Code's preview uses by default.
const md = markdownIt({ html: true, linkify: true });

export const sample = readFileSync(new URL('../../sample.md', import.meta.url), 'utf8');

export function renderMarkdown(source: string): string {
	return md.render(source);
}

export function createPreview(source: string, config?: object) {
	const configElement = config ? `<div hidden class="mht-config" data-config='${JSON.stringify(config)}'></div>` : '';

	const dom = new JSDOM(`<!DOCTYPE html><body><div class="markdown-body">${renderMarkdown(source)}${configElement}</div></body>`, { pretendToBeVisual: true, url: 'https://preview.test/' });
	const { window } = dom;
	const { document } = window;
	const scrolledTo: Element[] = [];
	const scrolledBack: number[] = [];
	// jsdom has no layout, so it does not implement scrolling.
	window.Element.prototype.scrollIntoView = function () { scrolledTo.push(this); };

	window.scrollTo = ((options: ScrollToOptions) => { scrolledBack.push(options.top!); }) as typeof window.scrollTo;

	return {
		window: window as unknown as Window & typeof globalThis,
		document,
		scrolledTo,
		/** Positions passed to `scrollTo`, used to return to an earlier place. */
		scrolledBack,
		body: () => document.querySelector('.markdown-body')!,
		/** Mimics the built-in preview, which patches the content and then fires this event. */
		edit(newSource: string) {
			document.querySelector('.markdown-body')!.innerHTML = renderMarkdown(newSource);
			window.dispatchEvent(new window.CustomEvent('vscode.markdown.updateContent'));
		},
		press(key: string, init: KeyboardEventInit = {}) {
			const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
			(document.activeElement ?? document.body).dispatchEvent(event);
			return event;
		},
		type(text: string) {
			const input = document.querySelector<HTMLInputElement>('.mht-input')!;
			input.value = text;
			input.dispatchEvent(new window.Event('input', { bubbles: true }));
		},
		moveMouse(clientX: number, target: Element = document.body) {
			target.dispatchEvent(new window.MouseEvent('mousemove', { clientX, bubbles: true }));
		},
		texts: (selector: string) => Array.from(document.querySelectorAll(selector), element => element.textContent),
	};
}

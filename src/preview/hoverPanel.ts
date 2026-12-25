import type { Config } from '../config.ts';
import type { Direction, Page } from './controller.ts';
import type { Heading } from './headings.ts';

/** Width of the strip along the edge that opens the panel, in pixels. */
const edgeWidth = 16;
/** Grace period before the panel hides, in milliseconds, so that overshooting its border does not close it. */
const hideDelay = 200;
/** A pinned panel needs at least this much room for the text next to it, in pixels. Otherwise it only opens on hover. */
const minTextWidth = 280;
const storageKey = 'markdown-hover-toc.pinned';

/** The panel at the edge of the preview, and the marks that hint at it while it is closed. */
export function createHoverPanel(page: Page) {
	const { document, signal } = page;
	const win = document.defaultView!;
	const html = document.documentElement;

	const panel = document.createElement('nav');
	panel.className = 'mht-panel';
	panel.setAttribute('aria-label', 'Table of contents');
	const header = document.createElement('div');
	header.className = 'mht-header';
	const title = document.createElement('span');
	title.textContent = 'Contents';
	const travelButtons = {
		back: createButton('mht-back', 'Back to where you were', 'M13 8H3M7 4 3 8l4 4'),
		forward: createButton('mht-forward', 'Forward again', 'M3 8h10M9 4l4 4-4 4'),
	};
	const pin = createButton('mht-pin', '', 'M5.5 1.5h5l-.7 5 2.2 2.5H4l2.2-2.5zM8 9v5.5');
	header.append(title, travelButtons.back, travelButtons.forward, pin);
	const list = document.createElement('div');
	list.className = 'mht-list';
	panel.append(header, list);

	const markers = document.createElement('div');
	markers.className = 'mht-markers';
	markers.setAttribute('aria-hidden', 'true');
	page.root.append(markers, panel);

	let config: Config;
	let headings: Heading[] = [];
	let current = -1;
	let isHovered = false;
	let wantsPin = false;
	let isPinned = false;
	let hideTimer: number | undefined;
	let frame: number | undefined;

	/** `path` is drawn in a 16 x 16 box. */
	function createButton(className: string, label: string, path: string) {
		const button = document.createElement('button');
		button.type = 'button';
		button.className = `mht-button ${className}`;
		button.title = label;
		button.setAttribute('aria-label', label);
		button.innerHTML = `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="${path}" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
		return button;
	}

	function updateButtons() {
		travelButtons.back.disabled = !page.canTravel('back');
		travelButtons.forward.disabled = !page.canTravel('forward');
	}

	function refresh(newConfig: Config) {
		config = newConfig;
		wantsPin = readPin(win, config['panel.pinned']);
		html.style.setProperty('--mht-width', `${config['panel.width']}px`);
		html.classList.toggle('mht-right', config['panel.side'] === 'right');

		headings = page.getHeadings(config['panel.maxLevel']);
		const items = headings.map(heading => {
			const item = document.createElement('button');
			item.type = 'button';
			item.className = 'mht-item';
			item.textContent = item.title = heading.text;
			item.style.setProperty('--mht-depth', String(heading.depth));
			item.addEventListener('click', () => {
				page.jumpTo(heading);
				highlight();
			});
			return item;
		});
		if (items.length) {
			list.replaceChildren(...items);
		} else {
			const empty = document.createElement('div');
			empty.className = 'mht-empty';
			empty.textContent = 'No headings';
			list.replaceChildren(empty);
		}
		markers.replaceChildren(...(config['panel.markers'] ? headings : []).map(({ depth }) => {
			const marker = document.createElement('div');
			marker.style.setProperty('--mht-depth', String(Math.min(depth, 3)));
			return marker;
		}));
		current = -1;
		updateButtons();
		layout();
		highlight();
	}

	/** Applies the open and pinned state to the page. */
	function layout() {
		isPinned = wantsPin && win.innerWidth >= config['panel.width'] + minTextWidth;
		const isOpen = isPinned || isHovered;
		if (isOpen && !panel.classList.contains('mht-open')) {
			revealCurrent();
		}
		panel.classList.toggle('mht-open', isOpen);
		markers.hidden = isOpen;
		html.classList.toggle('mht-pinned', isPinned);
		pin.setAttribute('aria-pressed', String(wantsPin));
		pin.title = wantsPin ? 'Unpin' : 'Keep open';
		pin.setAttribute('aria-label', pin.title);
	}

	function highlight() {
		const next = page.getCurrent(headings);
		if (next === current) {
			return;
		}
		for (const views of [list, markers]) {
			views.children[current]?.removeAttribute('aria-current');
			if (next >= 0) {
				views.children[next]?.setAttribute('aria-current', 'location');
			}
		}
		current = next;
		revealCurrent();
	}

	function revealCurrent() {
		if (current >= 0) {
			revealInList(list, list.children[current] as HTMLElement);
		}
	}

	function setHovered(value: boolean) {
		win.clearTimeout(hideTimer);
		hideTimer = undefined;
		if (isHovered !== value) {
			isHovered = value;
			layout();
		}
	}

	function hide() {
		setHovered(false);
	}

	function hideSoon() {
		if (isHovered) {
			hideTimer ??= win.setTimeout(hide, hideDelay);
		}
	}

	for (const direction of ['back', 'forward'] satisfies Direction[]) {
		travelButtons[direction].addEventListener('click', () => {
			page.travel(direction);
			highlight();
		});
	}

	pin.addEventListener('click', () => {
		wantsPin = !wantsPin;
		writePin(win, config['panel.pinned'], wantsPin);
		layout();
	});

	document.addEventListener('mousemove', event => {
		const distance = config['panel.side'] === 'right' ? html.clientWidth - event.clientX : event.clientX;
		const isInside = panel.classList.contains('mht-open') && panel.contains(event.target as Node);
		// A pressed button at the edge means the user is selecting text.
		if (isInside || (distance <= edgeWidth && event.buttons === 0)) {
			setHovered(true);
		} else if (distance > edgeWidth) {
			hideSoon();
		}
	}, { passive: true, signal });
	html.addEventListener('mouseleave', hideSoon, { signal });

	win.addEventListener('scroll', () => {
		frame ??= win.requestAnimationFrame(() => {
			frame = undefined;
			highlight();
		});
	}, { passive: true, signal });
	win.addEventListener('resize', layout, { signal });

	signal.addEventListener('abort', () => {
		win.clearTimeout(hideTimer);
		if (frame !== undefined) {
			win.cancelAnimationFrame(frame);
		}
		html.classList.remove('mht-pinned', 'mht-right');
		html.style.removeProperty('--mht-width');
	});

	return { refresh, hide, updateButtons };
}

/**
 * The pin button overrides the setting until the setting changes. The choice is kept per kind of preview, because
 * "Open Preview" and "Reopen Editor With" have separate storage.
 */
function readPin(win: Window, setting: boolean): boolean {
	try {
		const stored = JSON.parse(win.localStorage.getItem(storageKey) ?? 'null');
		return stored?.setting === setting ? stored.pinned === true : setting;
	} catch {
		return setting;
	}
}

function writePin(win: Window, setting: boolean, pinned: boolean) {
	try {
		win.localStorage.setItem(storageKey, JSON.stringify({ setting, pinned }));
	} catch {
		// Without storage the choice lasts until the preview reloads.
	}
}

/** Like `scrollIntoView({ block: 'nearest' })`, but never scrolls the page itself. */
export function revealInList(list: HTMLElement, item: HTMLElement) {
	const top = item.offsetTop;
	const bottom = top + item.offsetHeight;
	if (top < list.scrollTop) {
		list.scrollTop = top;
	} else if (bottom > list.scrollTop + list.clientHeight) {
		list.scrollTop = bottom - list.clientHeight;
	}
}

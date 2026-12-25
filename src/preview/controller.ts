import { defaultConfig, parseConfig, type Config } from '../config.ts';
import { matchesShortcut, parseShortcut, type Shortcut } from '../shortcut.ts';
import { currentHeading, extractHeadings, type Heading } from './headings.ts';
import { createHoverPanel } from './hoverPanel.ts';
import { createJumpList } from './jumpList.ts';

/** What the views need from the page. */
export interface Page {
	readonly document: Document;
	readonly root: HTMLElement;
	/** Aborted on dispose; pass it to every `addEventListener`. */
	readonly signal: AbortSignal;
	getHeadings(maxLevel?: number): Heading[];
	getCurrent(headings: readonly Heading[]): number;
	/** Scrolls to a heading and remembers the way back. */
	jumpTo(heading: Heading): void;
	/** Retraces the jumps. Does nothing when there is nowhere to go. */
	travel(direction: Direction): void;
	canTravel(direction: Direction): boolean;
	/** Starts trying out headings without committing to one. */
	startPreview(): Preview;
}

export type Direction = 'back' | 'forward';

export interface Preview {
	show(heading: Heading): void;
	/** Returns to where the preview started. */
	cancel(): void;
	/** Stays here and remembers the way back. */
	commit(): void;
}

/** A scroll position that survives edits further up: an offset from a heading, if there is one to hold on to. */
interface Position {
	readonly scrollY: number;
	readonly anchor?: { readonly element: HTMLElement; readonly offset: number };
	/** The heading jumped to, if this is where a jump ended. */
	readonly target?: HTMLElement;
}

export function createController(win: Window & typeof globalThis): { dispose(): void } {
	const { document } = win;
	const abort = new win.AbortController();
	const { signal } = abort;
	const isMac = /mac/i.test(win.navigator.platform);

	const root = document.createElement('div');
	root.className = 'mht-root';
	// VS Code opens the source editor on a double-click anywhere in the preview. Not in our UI.
	for (const type of ['click', 'dblclick']) {
		root.addEventListener(type, event => event.stopPropagation(), { signal });
	}

	let config!: Config;
	let jumpListShortcut: Shortcut | undefined;
	let jumpBackShortcut: Shortcut | undefined;
	let jumpForwardShortcut: Shortcut | undefined;
	let lastTarget: { element: HTMLElement; scrollY: number } | undefined;
	const trail: Record<Direction, Position[]> = { back: [], forward: [] };

	const isVisible = (element: Element) => element.isConnected && element.checkVisibility?.() !== false;

	/** The jump target, as long as the user has not scrolled away from it. */
	const getTarget = () => lastTarget && Math.abs(win.scrollY - lastTarget.scrollY) < 2 ? lastTarget.element : undefined;

	function getPosition(): Position {
		const headings = page.getHeadings();
		const element = headings[page.getCurrent(headings)]?.element;
		return {
			scrollY: win.scrollY,
			anchor: element && { element, offset: element.getBoundingClientRect().top },
			target: getTarget(),
		};
	}

	function restore({ scrollY, anchor, target }: Position) {
		const top = anchor && isVisible(anchor.element)
			? win.scrollY + anchor.element.getBoundingClientRect().top - anchor.offset
			: scrollY;
		win.scrollTo({ top, behavior: 'instant' });
		lastTarget = target && { element: target, scrollY: win.scrollY };
	}

	/** Call after a jump, with the position it started from. */
	function recordJump(from: Position) {
		trail.back.push(from);
		trail.forward = [];
		panel.updateButtons();
	}

	/** Returns the collapsed sections that had to be opened. */
	function scrollToHeading({ element }: Heading): HTMLDetailsElement[] {
		const opened: HTMLDetailsElement[] = [];
		for (let details = element.closest('details'); details; details = details.parentElement?.closest('details') ?? null) {
			if (!details.open) {
				details.open = true;
				opened.push(details);
			}
		}
		element.scrollIntoView({ block: 'start', behavior: 'instant' });
		lastTarget = { element, scrollY: win.scrollY };
		return opened;
	}

	const page: Page = {
		document,
		root,
		signal,
		getHeadings: maxLevel => extractHeadings(document.querySelector('.markdown-body'), maxLevel),
		getCurrent(headings) {
			// The page may be unable to scroll far enough to put the target on top. Trust the jump until the user scrolls.
			const target = getTarget();
			const index = target ? headings.findIndex(heading => heading.element === target) : -1;
			if (index >= 0) {
				return index;
			}
			const maxScroll = document.documentElement.scrollHeight - win.innerHeight;
			const tops = headings.map(({ element }) => isVisible(element) ? element.getBoundingClientRect().top : undefined);
			return currentHeading(tops, maxScroll > 0 && win.scrollY >= maxScroll - 1);
		},
		jumpTo(heading) {
			const from = getPosition();
			scrollToHeading(heading);
			recordJump(from);
		},
		canTravel: direction => trail[direction].length > 0,
		travel(direction) {
			const to = trail[direction].pop();
			if (to) {
				trail[direction === 'back' ? 'forward' : 'back'].push(getPosition());
				restore(to);
				panel.updateButtons();
			}
		},
		startPreview() {
			const start = getPosition();
			let opened: HTMLDetailsElement[] = [];
			let moved = false;
			const closeOpened = () => {
				opened.forEach(details => details.open = false);
				opened = [];
			};
			return {
				show(heading) {
					moved = true;
					closeOpened();
					opened = scrollToHeading(heading);
				},
				cancel() {
					if (moved) {
						moved = false;
						closeOpened();
						restore(start);
					}
				},
				commit() {
					if (moved) {
						recordJump(start);
					}
				},
			};
		},
	};

	const panel = createHoverPanel(page);
	const jumpList = createJumpList(page);
	document.body.append(root);

	function refresh() {
		// Only a customized configuration is sent. Ours comes last, after anything in the document itself.
		const json = Array.from(document.querySelectorAll<HTMLElement>('.markdown-body .mht-config')).pop()?.dataset.config;
		config = parseConfig(json);
		jumpListShortcut = parseShortcut(config.jumpListShortcut, defaultConfig.jumpListShortcut, isMac);
		jumpBackShortcut = parseShortcut(config.jumpBackShortcut, defaultConfig.jumpBackShortcut, isMac);
		jumpForwardShortcut = parseShortcut(config.jumpForwardShortcut, defaultConfig.jumpForwardShortcut, isMac);
		panel.refresh(config);
		jumpList.refresh();
	}

	refresh();
	if (!document.querySelector('.markdown-body')) {
		// The built-in script adds the document to the page, and it can run after this one.
		const observer = new win.MutationObserver(() => {
			if (document.querySelector('.markdown-body')) {
				observer.disconnect();
				refresh();
			}
		});
		observer.observe(document.body, { childList: true });
		signal.addEventListener('abort', () => observer.disconnect());
	}
	// Sent by the built-in preview after it has patched the page with edited content.
	win.addEventListener('vscode.markdown.updateContent', refresh, { signal });

	/** The way this key press leads, if there is somewhere to go. */
	function getDirection(event: KeyboardEvent): Direction | undefined {
		const direction = jumpBackShortcut && matchesShortcut(event, jumpBackShortcut) ? 'back'
			: jumpForwardShortcut && matchesShortcut(event, jumpForwardShortcut) ? 'forward'
				: undefined;
		// While the jump list is open, Alt+Left and Alt+Right move the text cursor.
		return direction && page.canTravel(direction) && !jumpList.isOpen() ? direction : undefined;
	}

	win.addEventListener('keydown', event => {
		const direction = getDirection(event);
		if (jumpListShortcut && matchesShortcut(event, jumpListShortcut)) {
			panel.hide();
			jumpList.show();
		} else if (direction) {
			page.travel(direction);
		} else {
			return; // Not ours, or nowhere to go: leave the key to VS Code.
		}
		// VS Code forwards key presses from a bubble listener on this same window. Stopping the event in the capture
		// phase keeps it from also running its own command.
		event.preventDefault();
		event.stopImmediatePropagation();
	}, { capture: true, signal });

	return {
		dispose() {
			abort.abort();
			root.remove();
		},
	};
}

import type { Page, Preview } from './controller.ts';
import type { Heading } from './headings.ts';
import { revealInList } from './hoverPanel.ts';
import { searchHeadings, type Match } from './search.ts';

export function createJumpList(page: Page) {
	const { document, signal } = page;

	const dialog = document.createElement('div');
	dialog.className = 'mht-jump';
	dialog.hidden = true;
	dialog.setAttribute('role', 'dialog');
	dialog.setAttribute('aria-label', 'Go to heading');

	const input = document.createElement('input');
	input.type = 'text';
	input.className = 'mht-input';
	input.placeholder = 'Go to heading';
	input.spellcheck = false;
	input.autocomplete = 'off';
	input.setAttribute('role', 'combobox');
	input.setAttribute('aria-label', 'Go to heading');
	input.setAttribute('aria-expanded', 'true');
	input.setAttribute('aria-controls', 'mht-options');

	const list = document.createElement('div');
	list.className = 'mht-options';
	list.id = 'mht-options';
	list.setAttribute('role', 'listbox');
	list.setAttribute('aria-label', 'Headings');

	dialog.append(input, list);
	page.root.append(dialog);

	let headings: Heading[] = [];
	/** The rows shown. */
	let matches: Match[] = [];
	/** Index into `matches`. */
	let selected = 0;
	/** Scrolls the page along with the selection while the list is open. */
	let preview: Preview | undefined;

	/** Rebuilds the rows and selects `preferred` (an index into `headings`) if it is still listed. */
	function render(preferred: number) {
		matches = searchHeadings(headings, input.value);
		if (matches.length) {
			list.replaceChildren(...matches.map(createOption));
		} else {
			const empty = document.createElement('div');
			empty.className = 'mht-empty';
			empty.textContent = headings.length ? 'No matching headings' : 'No headings';
			list.replaceChildren(empty);
		}
		select(Math.max(0, matches.findIndex(match => match.index === preferred)));
	}

	function createOption({ index, positions }: Match, row: number): HTMLElement {
		const heading = headings[index];
		const option = document.createElement('div');
		option.className = 'mht-item';
		option.id = `mht-option-${row}`;
		option.setAttribute('role', 'option');
		// Search results are sorted by relevance, where indentation would be misleading.
		option.style.setProperty('--mht-depth', String(isSearching() ? 0 : heading.depth));
		const label = document.createElement('span');
		label.className = 'mht-label';
		label.append(...highlightMatches(heading.text, positions));
		option.append(label);
		if (heading.parent >= 0) {
			// Tells headings with the same text apart.
			const parent = document.createElement('span');
			parent.className = 'mht-parent';
			parent.textContent = headings[heading.parent].text;
			option.append(parent);
		}
		// Keep the focus in the input; losing it closes the list before the click arrives.
		option.addEventListener('mousedown', event => event.preventDefault());
		option.addEventListener('click', () => accept(row));
		return option;
	}

	const isSearching = () => input.value.trim() !== '';

	function highlightMatches(text: string, positions: ReadonlySet<number>): (Node | string)[] {
		const parts: (Node | string)[] = [];
		for (let start = 0, end; start < text.length; start = end) {
			const isMatch = positions.has(start);
			for (end = start + 1; end < text.length && positions.has(end) === isMatch; end++) { }
			if (isMatch) {
				const mark = document.createElement('mark');
				mark.textContent = text.slice(start, end);
				parts.push(mark);
			} else {
				parts.push(text.slice(start, end));
			}
		}
		return parts;
	}

	function select(row: number) {
		list.children[selected]?.removeAttribute('aria-selected');
		selected = row;
		const option = matches.length ? list.children[row] as HTMLElement : undefined;
		if (option) {
			option.setAttribute('aria-selected', 'true');
			input.setAttribute('aria-activedescendant', option.id);
			revealInList(list, option);
		} else {
			input.removeAttribute('aria-activedescendant');
		}
	}

	function accept(row: number) {
		if (matches[row]) {
			select(row);
			previewSelected();
			hide();
		}
	}

	function previewSelected() {
		const match = matches[selected];
		if (match) {
			preview?.show(headings[match.index]);
		}
	}

	function show() {
		if (dialog.hidden) {
			dialog.hidden = false;
			input.value = '';
			headings = page.getHeadings();
			preview = page.startPreview();
			render(page.getCurrent(headings));
		}
		input.focus({ preventScroll: true });
		input.select();
	}

	/** Leaves the page where it is, so that it does not move under a click that closes the list. */
	function hide() {
		if (!dialog.hidden) {
			dialog.hidden = true;
			input.blur();
			preview?.commit();
			preview = undefined;
		}
	}

	function refresh() {
		if (dialog.hidden) {
			return;
		}
		const element = headings[matches[selected]?.index]?.element;
		headings = page.getHeadings();
		render(headings.findIndex(heading => heading.element === element));
	}

	input.addEventListener('input', () => {
		if (isSearching()) {
			render(-1);
			previewSelected();
		} else {
			preview?.cancel();
			render(page.getCurrent(headings));
		}
	}, { signal });
	input.addEventListener('blur', hide, { signal });
	input.addEventListener('keydown', event => {
		if (event.isComposing) {
			return;
		}
		const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
		const isPlain = !event.ctrlKey && !event.metaKey && !event.altKey;
		if (isPlain && move) {
			event.preventDefault();
			if (matches.length) {
				select((selected + move + matches.length) % matches.length);
				previewSelected();
			}
		} else if (isPlain && event.key === 'Enter') {
			event.preventDefault();
			accept(selected);
		} else if (isPlain && event.key === 'Escape') {
			event.preventDefault();
			preview?.cancel();
			hide();
		}
		// Typing must not trigger VS Code keybindings. Shortcuts such as Cmd+V need VS Code, so let them through.
		if (isPlain && !/^F\d+$/.test(event.key)) {
			event.stopPropagation();
		}
	}, { signal });

	return { show, refresh, isOpen: () => !dialog.hidden };
}

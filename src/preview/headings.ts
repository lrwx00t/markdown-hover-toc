export interface Heading {
	readonly element: HTMLElement;
	readonly text: string;
	/** 1-6, from the tag name. */
	readonly level: number;
	/** Indentation step. A skipped level (h1 -> h4) still indents by one step only. */
	readonly depth: number;
	/** Index of the enclosing heading, or -1. */
	readonly parent: number;
}

/** Content that VS Code or KaTeX adds inside headings and that is not part of the visible title. */
const ignoredContent = '.katex-mathml, .diff-modification-gutter, .diff-change-indicator, script, style';

/** `maxLevel` leaves out deeper headings: 2 keeps h1 and h2. */
export function extractHeadings(root: ParentNode | null, maxLevel = 6): Heading[] {
	if (!root) {
		return [];
	}
	const found = Array.from(root.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6'), element => ({
		element,
		text: visibleText(element).replace(/\s+/g, ' ').trim(),
		level: Number(element.tagName[1]),
	})).filter(heading => heading.text && heading.level <= maxLevel);

	const nesting = nest(found.map(heading => heading.level));
	return found.map((heading, i) => ({ ...heading, ...nesting[i] }));
}

export function nest(levels: readonly number[]): { depth: number; parent: number }[] {
	const ancestors: number[] = [];
	return levels.map((level, i) => {
		while (ancestors.length && levels[ancestors[ancestors.length - 1]] >= level) {
			ancestors.pop();
		}
		const result = { depth: ancestors.length, parent: ancestors[ancestors.length - 1] ?? -1 };
		ancestors.push(i);
		return result;
	});
}

/**
 * Index of the section being read: the last heading at or above the top of the viewport, or -1 before the first one.
 * `tops` holds viewport offsets; hidden headings are `undefined`.
 */
export function currentHeading(tops: readonly (number | undefined)[], atBottom: boolean): number {
	const threshold = 16;
	let current = -1;
	tops.forEach((top, i) => {
		// The last sections may be too short to ever reach the top, so the end of the page selects the last one.
		if (top !== undefined && (atBottom || top <= threshold)) {
			current = i;
		}
	});
	return current;
}

function visibleText(node: Node): string {
	if (node.nodeType === 3 /* text */) {
		return node.nodeValue ?? '';
	}
	if (node.nodeType !== 1 /* element */) {
		return '';
	}
	const element = node as Element;
	if (element.matches(ignoredContent)) {
		return '';
	}
	if (element.tagName === 'IMG') {
		return element.getAttribute('alt') ?? '';
	}
	if (element.tagName === 'BR') {
		return ' ';
	}
	return Array.from(element.childNodes, visibleText).join('');
}

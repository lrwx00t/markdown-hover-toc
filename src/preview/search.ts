export interface Match {
	/** Index into the searched headings. */
	readonly index: number;
	/** Offsets of the matched characters in the heading text. */
	readonly positions: ReadonlySet<number>;
}

/**
 * Headings that match every word of the query, best match first; equally good matches keep their document order.
 *
 * A word matches where it appears in the text, or as an abbreviation: each letter has to follow the previous match or
 * start a word, so "gst" finds "Getting started" but not any text that merely contains those letters.
 */
export function searchHeadings(headings: readonly { text: string }[], query: string): Match[] {
	const words = lowerCase(query).split(/\s+/).filter(Boolean);
	return headings
		.map(({ text }, index) => {
			const haystack = lowerCase(text);
			const positions = new Set<number>();
			let score = 0;
			for (const word of words) {
				const match = matchWord(haystack, word);
				if (!match) {
					return undefined;
				}
				score += match.score;
				match.positions.forEach(position => positions.add(position));
			}
			return { index, positions, score };
		})
		.filter(match => match !== undefined)
		.sort((a, b) => b.score - a.score);
}

function matchWord(text: string, word: string): { score: number; positions: number[] } | undefined {
	let best = -1;
	let score = 0;
	for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) {
		const candidate = at === 0 ? 4 : isWordStart(text, at) ? 3 : 2;
		if (candidate > score) {
			[best, score] = [at, candidate];
		}
	}
	if (best >= 0) {
		return { score, positions: Array.from({ length: word.length }, (_, i) => best + i) };
	}
	const positions = matchAbbreviation(text, word);
	return positions && { score: 1, positions };
}

function matchAbbreviation(text: string, word: string): number[] | undefined {
	const deadEnds = new Set<string>();

	/** Matches `word` from `i` on, given that the previous letter matched just before `from`. */
	function search(i: number, from: number): number[] | undefined {
		if (i === word.length) {
			return [];
		}
		const key = `${i},${from}`;
		if (deadEnds.has(key)) {
			return undefined;
		}
		for (let at = from; at < text.length; at++) {
			if (text[at] === word[i] && ((i > 0 && at === from) || isWordStart(text, at))) {
				const rest = search(i + 1, at + 1);
				if (rest) {
					return [at, ...rest];
				}
			}
		}
		deadEnds.add(key);
		return undefined;
	}

	return search(0, 0);
}

function isWordStart(text: string, at: number): boolean {
	return /[\p{L}\p{N}]/u.test(text[at]) && (at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1]));
}

/** `toLowerCase` can change the length of a text ("İ"), which would shift the matched positions. */
function lowerCase(text: string): string {
	return text.replace(/./gsu, char => {
		const lower = char.toLowerCase();
		return lower.length === char.length ? lower : char;
	});
}

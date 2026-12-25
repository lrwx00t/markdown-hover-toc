import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchHeadings } from '../../src/preview/search.ts';

/** Results with the matched characters in brackets. */
function search(texts: string[], query: string): string[] {
	return searchHeadings(texts.map(text => ({ text })), query).map(({ index, positions }) =>
		Array.from({ length: texts[index].length }, (_, i) => positions.has(i) ? `[${texts[index][i]}]` : texts[index][i])
			.join('').replaceAll('][', ''));
}

test('an empty query lists everything in document order', () => {
	assert.deepEqual(search(['B', 'A'], ' '), ['B', 'A']);
});

test('every word has to match, in any order and case', () => {
	assert.deepEqual(search(['Get the code', 'Get started'], 'CODE get'), ['[Get] the [code]']);
	assert.deepEqual(search(['Get the code'], 'get nope'), []);
});

test('finds abbreviations made of the starts of words', () => {
	assert.deepEqual(search(['Getting started', 'Lightest'], 'gst'), ['[G]etting [st]arted']);
	assert.deepEqual(search(['VS Code: open-preview API'], 'oprapi'), ['VS Code: [o]pen-[pr]eview [API]']);
	// Has to try again when the first possible letter leads nowhere.
	assert.deepEqual(search(['Some short text sample'], 'sts'), ['[S]ome short [t]ext [s]ample']);
});

test('does not match letters that are merely somewhere in the text', () => {
	assert.deepEqual(search(['A very long heading that does not fit into the panel with an ellipsis'], 'fille'), []);
});

test('sorts by relevance, then by document order', () => {
	assert.deepEqual(search(['Such early trials', 'Reset', 'The setup', 'Setup', 'Settings'], 'set'),
		['[Set]up', '[Set]tings', 'The [set]up', 'Re[set]', '[S]uch [e]arly [t]rials']);
});

test('keeps positions right when lower case changes the length, and stays fast on repetitive text', () => {
	assert.deepEqual(search(['İİ Setup'], 'setup'), ['İİ [Setup]']);
	const start = performance.now();
	assert.deepEqual(search(['a '.repeat(500)], 'a'.repeat(40) + 'b'), []);
	assert.ok(performance.now() - start < 1000);
});

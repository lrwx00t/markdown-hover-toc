import assert from 'node:assert/strict';
import { test } from 'node:test';
import { currentHeading, extractHeadings, nest } from '../../src/preview/headings.ts';
import { createPreview, sample } from './helpers.ts';

const extract = (source: string) => extractHeadings(createPreview(source).body());
const outline = (source: string) => extract(source).map(({ depth, text }) => '  '.repeat(depth) + text);

test('nests headings by level', () => {
	assert.deepEqual(outline('# A\n## B\n### C\n## D\n# E'), ['A', '  B', '    C', '  D', 'E']);
});

test('indents skipped levels by one step and keeps the real level', () => {
	const headings = extract('# A\n#### B\n###### C\n## D');
	assert.deepEqual(headings.map(h => h.depth), [0, 1, 2, 1]);
	assert.deepEqual(headings.map(h => h.level), [1, 4, 6, 2]);
	assert.deepEqual(headings.map(h => h.parent), [-1, 0, 1, 0]);
});

test('starts at depth 0 when the document does not start with a level-one heading', () => {
	assert.deepEqual(nest([3, 2, 3, 1]), [
		{ depth: 0, parent: -1 }, { depth: 0, parent: -1 }, { depth: 1, parent: 1 }, { depth: 0, parent: -1 },
	]);
});

test('keeps duplicate headings as separate entries', () => {
	const [, first, , second] = extract('# A\n## Setup\n# B\n## Setup');
	assert.equal(first.text, second.text);
	assert.notEqual(first.element, second.element);
	assert.deepEqual([first.parent, second.parent], [0, 2]);
});

test('uses the visible text of inline code, links, emphasis and images', () => {
	assert.deepEqual(outline('# Run `npm  test`\n# A [link](http://x.y) here\n# **B** *i*\n# ![alt text](x.png)'),
		['Run npm test', 'A link here', 'B i', 'alt text']);
});

test('ignores # lines that are not headings', () => {
	assert.deepEqual(outline('```sh\n# no\n```\n\n~~~\n# no\n~~~\n\n    # no\n\n`# no` #no \n\n\\# no\n\n# yes'), ['yes']);
});

test('finds setext, quoted and raw HTML headings', () => {
	assert.deepEqual(outline('One\n===\n\n> ## Two\n\n<h3>Three</h3>'), ['One', '  Two', '    Three']);
});

test('returns nothing without headings, for empty headings and without a document', () => {
	assert.deepEqual(extract('just text'), []);
	assert.deepEqual(extract('#\n\ntext'), []);
	assert.deepEqual(extractHeadings(null), []);
});

test('leaves out content that VS Code and KaTeX add inside headings', () => {
	const preview = createPreview('# Title');
	preview.document.querySelector('h1')!.insertAdjacentHTML('beforeend',
		'<div class="diff-modification-gutter">old</div><span class="katex-mathml">x^2</span>');
	assert.equal(extractHeadings(preview.body())[0].text, 'Title');
});

test('leaves out headings below the deepest level', () => {
	const headings = extractHeadings(createPreview('# A\n### B\n## C').body(), 2);
	assert.deepEqual(headings.map(({ text, depth, parent }) => [text, depth, parent]), [['A', 0, -1], ['C', 1, 0]]);
});

test('picks the section being read', () => {
	assert.equal(currentHeading([50, 100], false), -1);
	assert.equal(currentHeading([-50, 0, 100], false), 1);
	assert.equal(currentHeading([-50, undefined, 100], false), 0);
	assert.equal(currentHeading([-50, 200, 300], true), 2);
	assert.equal(currentHeading([], true), -1);
});

test('extracts the outline of sample.md', () => {
	const lines = outline(sample).filter(line => !/^\s*Section \d+$/.test(line));
	assert.deepEqual(lines, [
		'Sample document',
		'  Getting started',
		'    Setup',
		'  Usage',
		'    Setup',
		'  Inline code in a heading',
		'    A link to VS Code in a heading',
		'    Bold, italic and struck text',
		'    An image: logo alt text',
		'  Skipped levels',
		'    Level four directly under level two',
		'      Level six directly under level four',
		'    Back to level three',
		'  Lines that are not headings',
		'Setext level one',
		'  Setext level two',
		'  Heading in a quote',
		'  Raw HTML heading',
		'    Heading in a collapsed section',
		'  Symbols: <angle> & "quotes" — 日本語 🎉',
		'  A very long heading that does not fit into the panel and therefore has to be cut off with an ellipsis at the end',
		'  Filler',
		'  The end',
	]);
});

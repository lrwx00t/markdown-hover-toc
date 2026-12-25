import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { defaultConfig, parseConfig } from '../../src/config.ts';

test('the defaults match package.json', () => {
	const manifest = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
	const declared = Object.entries<{ default: unknown }>(manifest.contributes.configuration.properties)
		.map(([key, { default: value }]) => [key.replace('markdownHoverToc.', ''), value]);
	assert.deepEqual(Object.fromEntries(declared), defaultConfig);
});

test('replaces missing and unusable values', () => {
	assert.deepEqual(parseConfig(undefined), defaultConfig);
	assert.deepEqual(parseConfig('not json'), defaultConfig);
	assert.deepEqual(parseConfig('null'), defaultConfig);
	assert.deepEqual(parseConfig('{"panel.side":"top","panel.width":"wide","panel.maxLevel":0,"other":1}'),
		{ ...defaultConfig, 'panel.maxLevel': 1 });
	assert.equal(parseConfig('{"panel.width":5000}')['panel.width'], 800);
});

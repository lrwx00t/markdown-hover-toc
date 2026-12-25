import { build } from 'esbuild';

const production = process.argv.includes('--production');
const common = { bundle: true, minify: production, sourcemap: false, logLevel: 'info' };

await Promise.all([
	build({
		...common,
		entryPoints: ['src/extension.ts'],
		outfile: 'dist/extension.cjs',
		platform: 'node',
		format: 'cjs',
		target: 'node20',
		external: ['vscode'],
	}),
	build({
		...common,
		entryPoints: ['src/preview/index.ts'],
		outfile: 'dist/preview.js',
		platform: 'browser',
		format: 'iife',
		target: 'chrome120',
	}),
]);

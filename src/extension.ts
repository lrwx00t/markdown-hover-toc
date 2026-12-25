import type { MarkdownIt } from 'markdown-it';
import * as vscode from 'vscode';
import { defaultConfig } from './config.ts';

const section = 'markdownHoverToc';

export function activate(context: vscode.ExtensionContext) {
	context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => {
		if (event.affectsConfiguration(section)) {
			void vscode.commands.executeCommand('markdown.preview.refresh');
		}
	}));

	return { extendMarkdownIt };
}

/**
 * Preview scripts cannot read settings, so changed settings travel to the preview as a hidden element at the end of the
 * rendered document.
 */
function extendMarkdownIt(md: MarkdownIt): MarkdownIt {
	const render = md.renderer.render;
	md.renderer.render = function (...args) {
		const html = render.apply(this, args);
		const settings = vscode.workspace.getConfiguration(section);
		const changed = Object.entries(defaultConfig)
			.map(([key, value]) => [key, settings.get(key, value)] as const)
			.filter(([key, value]) => value !== defaultConfig[key as keyof typeof defaultConfig]);
		return changed.length
			? `${html}<div hidden class="mht-config" data-config="${md.utils.escapeHtml(JSON.stringify(Object.fromEntries(changed)))}"></div>`
			: html;
	};
	return md;
}

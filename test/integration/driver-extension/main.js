// Runs inside the VS Code instance under test: opens the document the way the scenario asks for, then reports whether
// the extension is loaded and active.
const vscode = require('vscode');
const fs = require('fs');

exports.activate = async () => {
	const { MHT_KIND: kind, MHT_DOC: doc, MHT_REPORT: report, MHT_ID: id } = process.env;
	const uri = vscode.Uri.file(doc);
	try {
		if (kind === 'editor') {
			await vscode.window.showTextDocument(uri);
		} else if (kind === 'preview') {
			await vscode.commands.executeCommand('markdown.showPreview', uri);
		} else {
			await vscode.commands.executeCommand('vscode.openWith', uri, 'vscode.markdown.preview.editor');
		}
		// The preview activates it as a markdown-it plugin. Rendering does the same when only an editor is open.
		await vscode.commands.executeCommand('markdown.api.render', '# x');
		const extension = vscode.extensions.getExtension(id);
		fs.writeFileSync(report, JSON.stringify({
			found: !!extension,
			active: !!extension?.isActive,
			vscode: vscode.version,
			viewType: vscode.window.tabGroups.activeTabGroup.activeTab?.input?.viewType,
		}));
	} catch (error) {
		fs.writeFileSync(report, JSON.stringify({ error: String(error) }));
	}
};

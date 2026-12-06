// Gone language client.
//
// The language server is gonepls: a gopls build that answers a .gone file
// with the Go text the GONE compiler materialized, so diagnostics, completion
// and navigation land in the .gone source through //line directives. The
// materialized files are found through the overlay manifest the gone driver
// writes (<workspace>/.gone/overlay.json), passed as GONE_OVERLAY.
const fs = require('fs');
const path = require('path');
const vscode = require('vscode');
const { LanguageClient } = require('vscode-languageclient/node');

let client;
let warned = false;

function configuration() {
	const cfg = vscode.workspace.getConfiguration('gone');
	const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
	const root = folder ? folder.uri.fsPath : undefined;

	let overlay = cfg.get('overlayPath') || '';
	if (!overlay && root) {
		overlay = path.join(root, '.gone', 'overlay.json');
	}

	return {
		server: cfg.get('serverPath') || 'gonepls',
		goroot: cfg.get('goroot') || process.env.GOROOT || '',
		overlay,
		root,
		folder,
	};
}

function start() {
	const s = configuration();

	const env = Object.assign({}, process.env);
	if (s.goroot) {
		env.GOROOT = s.goroot;
		env.PATH = path.join(s.goroot, 'bin') + path.delimiter + (env.PATH || '');
	}
	if (s.overlay) {
		env.GONE_OVERLAY = s.overlay;
	}

	const output = vscode.window.createOutputChannel('Gone Language Server');
	output.appendLine(`gonepls: ${s.server}`);
	if (s.overlay) output.appendLine(`overlay: ${s.overlay}`);

	const serverOptions = {
		run: { command: s.server, args: [], options: { env, cwd: s.root } },
		debug: { command: s.server, args: ['-debug'], options: { env, cwd: s.root } },
	};
	const clientOptions = {
		documentSelector: [{ scheme: 'file', language: 'gone' }],
		workspaceFolder: s.folder,
		outputChannel: output,
	};

	client = new LanguageClient('gone', 'Gone Language Server', serverOptions, clientOptions);
	client.start().catch((err) => {
		vscode.window.showErrorMessage(`Gone: не удалось запустить ${s.server}: ${err}`);
	});

	// The manifest is written by `gone build`/`gone overlay`; gonepls reads it
	// once per process, so a stale manifest needs "Gone: Restart Server".
	if (s.overlay && !warned) {
		warned = true;
		if (!fs.existsSync(s.overlay)) {
			vscode.window.showWarningMessage(
				`Gone: нет ${s.overlay} — выполни "gone overlay ./src" и перезапусти сервер.`);
		}
	}
}

async function restart() {
	if (client) {
		const old = client;
		client = undefined;
		await old.stop();
	}
	start();
}

function activate(context) {
	start();

	context.subscriptions.push(vscode.commands.registerCommand('gone.restartServer', restart));
	context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(async (e) => {
		if (e.affectsConfiguration('gone')) {
			await restart();
		}
	}));
}

function deactivate() {
	if (!client) {
		return undefined;
	}
	const old = client;
	client = undefined;
	return old.stop();
}

module.exports = { activate, deactivate };

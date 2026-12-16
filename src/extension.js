// Gone language client: starts gonepls for the `gone` language.
//
// gonepls is gopls built for the GONE toolchain (tools/gopls/gonepls). It
// serves a .gone file as the Go text the toolchain materialized for it; the
// mapping comes from the overlay manifest that `gone overlay` / `gone build`
// writes to <module>/.gone/overlay.json and that gonepls reads from
// $GONE_OVERLAY. See gone/doc/15.editor.md in the GONE repository.
'use strict';

const fs = require('fs');
const path = require('path');
const vscode = require('vscode');
const { LanguageClient, RevealOutputChannelOn } = require('vscode-languageclient/node');

const exe = process.platform === 'win32' ? '.exe' : '';

/** @type {LanguageClient | undefined} */
let client;
/** @type {vscode.OutputChannel} */
let output;

function config() {
	return vscode.workspace.getConfiguration('gone');
}

function firstFolder() {
	const folders = vscode.workspace.workspaceFolders;
	return folders && folders.length > 0 ? folders[0].uri.fsPath : undefined;
}

// expand resolves ${workspaceFolder}, ${env:NAME} and a leading ~.
function expand(value) {
	if (!value) {
		return value;
	}
	const ws = firstFolder() || '';
	value = value.replace(/\$\{workspaceFolder\}/g, ws);
	value = value.replace(/\$\{env:([^}]+)\}/g, (_, name) => process.env[name] || '');
	if (value === '~' || value.startsWith('~/') || value.startsWith('~\\')) {
		value = path.join(require('os').homedir(), value.slice(1));
	}
	if (!path.isAbsolute(value) && ws) {
		value = path.join(ws, value);
	}
	return value;
}

function isFile(p) {
	try {
		return fs.statSync(p).isFile();
	} catch {
		return false;
	}
}

function onPath(name) {
	for (const dir of (process.env.PATH || '').split(path.delimiter)) {
		if (dir && isFile(path.join(dir, name))) {
			return path.join(dir, name);
		}
	}
	return undefined;
}

// resolve finds GOROOT, the server binary and the overlay manifest.
function resolve() {
	const cfg = config();
	const goroot = expand(cfg.get('goroot')) || process.env.GOROOT || undefined;

	let server = expand(cfg.get('serverPath'));
	if (!server && goroot && isFile(path.join(goroot, 'bin', 'gonepls' + exe))) {
		server = path.join(goroot, 'bin', 'gonepls' + exe);
	}
	if (!server) {
		server = onPath('gonepls' + exe);
	}

	let overlay = expand(cfg.get('overlayPath'));
	if (!overlay && firstFolder()) {
		overlay = path.join(firstFolder(), '.gone', 'overlay.json');
	}
	return { goroot, server, overlay };
}

async function start(context) {
	const { goroot, server, overlay } = resolve();
	if (!server || !isFile(server)) {
		const msg = server
			? `Gone: gonepls not found at ${server}.`
			: 'Gone: gonepls not found: set "gone.serverPath" or "gone.goroot", or put gonepls on PATH.';
		output.appendLine(msg);
		vscode.window.showErrorMessage(msg, 'Open Settings').then((pick) => {
			if (pick) {
				vscode.commands.executeCommand('workbench.action.openSettings', 'gone.');
			}
		});
		return;
	}

	const env = Object.assign({}, process.env);
	if (goroot) {
		env.GOROOT = goroot;
		// go list must be the GONE toolchain's go, not a stock one on PATH.
		env.PATH = path.join(goroot, 'bin') + path.delimiter + (env.PATH || '');
	}
	if (overlay) {
		env.GONE_OVERLAY = overlay;
		if (!isFile(overlay)) {
			output.appendLine(`overlay manifest ${overlay} does not exist yet: run "gone overlay ./..." in the module`);
		}
	}

	const flags = config().get('serverArgs') || [];
	output.appendLine(`starting ${server} ${flags.join(' ')}`);
	output.appendLine(`  GOROOT=${env.GOROOT || ''}`);
	output.appendLine(`  GONE_OVERLAY=${env.GONE_OVERLAY || ''}`);

	const root = firstFolder();
	const run = { command: server, args: flags, options: { env, cwd: root } };
	client = new LanguageClient(
		'gone',
		'Gone (gonepls)',
		{ run, debug: run },
		{
			documentSelector: [{ scheme: 'file', language: 'gone' }],
			workspaceFolder: vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0],
			outputChannel: output,
			revealOutputChannelOn: RevealOutputChannelOn.Never,
			initializationOptions: config().get('serverSettings') || {},
			synchronize: {
				// A rebuild rewrites the manifest; gonepls re-reads it itself,
				// but source changes on disk must still reach the server.
				fileEvents: vscode.workspace.createFileSystemWatcher('**/*.{go,gone,mod,sum,work}'),
			},
		},
	);
	try {
		await client.start();
	} catch (err) {
		output.appendLine(`gonepls failed to start: ${err && err.message ? err.message : err}`);
		vscode.window.showErrorMessage(`Gone: gonepls failed to start (see the "Gone" output).`);
		client = undefined;
	}
}

async function stop() {
	if (client) {
		const c = client;
		client = undefined;
		try {
			await c.stop();
		} catch (err) {
			output.appendLine(`stopping gonepls: ${err && err.message ? err.message : err}`);
		}
	}
}

async function activate(context) {
	output = vscode.window.createOutputChannel('Gone');
	context.subscriptions.push(output);

	context.subscriptions.push(
		vscode.commands.registerCommand('gone.restartServer', async () => {
			await stop();
			await start(context);
		}),
		vscode.workspace.onDidChangeConfiguration(async (e) => {
			if (e.affectsConfiguration('gone')) {
				await stop();
				await start(context);
			}
		}),
	);

	await start(context);
}

function deactivate() {
	return stop();
}

module.exports = { activate, deactivate };

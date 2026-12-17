// Gone language client: starts gonepls for the `gone` language.
//
// gonepls is gopls built for the GONE toolchain (tools/gopls/gonepls). It
// serves a .gone file as the Go text the toolchain materialized for it; the
// mapping comes from the overlay manifest that `gone overlay` / `gone build`
// writes to <module>/.gone/overlay.json and that gonepls reads from
// $GONE_OVERLAY. See gone/doc/15.editor.md in the GONE repository.
'use strict';

const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vscode = require('vscode');
const { LanguageClient, RevealOutputChannelOn } = require('vscode-languageclient/node');

// gonepls is gopls: it announces the same gopls.* commands, and
// vscode-languageclient registers a server's commands in VS Code globally.
// With the Go extension's gopls running in the same window, the second
// client to start fails with "command 'gopls.add_dependency' already
// exists". The commands of gonepls are registered as gone.gopls.* instead,
// and the middleware below renames them in what the server sends back.
const commandPrefix = 'gone.';
/** @type {Set<string>} */
const serverCommands = new Set();

// rename points a command of gonepls at its gone.* registration, in place.
function rename(cmd) {
	if (cmd && typeof cmd.command === 'string' && serverCommands.has(cmd.command)) {
		cmd.command = commandPrefix + cmd.command;
	}
	return cmd;
}

function renameAction(item) {
	if (!item) {
		return item;
	}
	if (typeof item.command === 'string') {
		return rename(item); // a Command
	}
	rename(item.command); // a CodeAction
	return item;
}

function renameAll(items, fn) {
	if (Array.isArray(items)) {
		items.forEach(fn);
	}
	return items;
}

function renameCompletion(result) {
	const items = Array.isArray(result) ? result : result && result.items;
	renameAll(items, (item) => rename(item.command));
	return result;
}

const middleware = {
	provideCodeActions: async (doc, range, ctx, token, next) => renameAll(await next(doc, range, ctx, token), renameAction),
	resolveCodeAction: async (item, token, next) => renameAction(await next(item, token)),
	provideCodeLenses: async (doc, token, next) => renameAll(await next(doc, token), (lens) => rename(lens.command)),
	resolveCodeLens: async (lens, token, next) => {
		const res = await next(lens, token);
		if (res) {
			rename(res.command);
		}
		return res;
	},
	provideCompletionItem: async (doc, pos, ctx, token, next) => renameCompletion(await next(doc, pos, ctx, token)),
	resolveCompletionItem: async (item, token, next) => {
		const res = await next(item, token);
		if (res) {
			rename(res.command);
		}
		return res;
	},
};

// ownCommands makes the client register the server's commands under
// commandPrefix; invoking one sends the original name to gonepls.
function ownCommands(c) {
	const feature = c.getFeature('workspace/executeCommand');
	if (!feature) {
		return;
	}
	feature.register = function (data) {
		const disposables = [];
		for (const command of (data.registerOptions && data.registerOptions.commands) || []) {
			serverCommands.add(command);
			disposables.push(vscode.commands.registerCommand(commandPrefix + command, (...args) =>
				c.sendRequest('workspace/executeCommand', { command, arguments: args }).then(undefined, (err) => {
					output.appendLine(`${command}: ${err && err.message ? err.message : err}`);
					vscode.window.showErrorMessage(`Gone: ${command} failed: ${err && err.message ? err.message : err}`);
				}),
			));
		}
		this._commands.set(data.id, disposables);
	};
}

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
	// An unset ${env:NAME} leaves nothing: that is an unset setting, not
	// the workspace folder the join below would make of it.
	value = value.trim();
	if (!value) {
		return undefined;
	}
	if (value === '~' || value.startsWith('~/') || value.startsWith('~\\')) {
		value = path.join(os.homedir(), value.slice(1));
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

// installRoots are where the GONE installers put the toolchain: the msi,
// pkg, deb and rpm packages (gone/tools/gonedist) and install.ps1/install.sh.
// The packages do not set GOROOT, and an app started from the Dock does not
// see the shell's PATH, so these are looked at last.
function installRoots() {
	const home = os.homedir();
	if (process.platform === 'win32') {
		return [
			process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'Gone'),
			process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Gone'),
		].filter(Boolean);
	}
	if (process.platform === 'darwin') {
		return ['/usr/local/gone', path.join(home, '.local', 'share', 'gone')];
	}
	return ['/usr/lib/gone', path.join(home, '.local', 'share', 'gone')];
}

// toolchainOf returns the GOROOT a gonepls binary was installed with: the
// directory above its bin/, when that bin/ has the go command too.
function toolchainOf(server) {
	if (!server) {
		return undefined;
	}
	const root = path.dirname(path.dirname(server));
	return isFile(goTool(root)) ? root : undefined;
}

// resolve finds GOROOT, the server binary and the overlay manifest.
function resolve() {
	const cfg = config();
	const gorootSetting = expand(cfg.get('goroot'));
	const envRoot = process.env.GOROOT || undefined;
	const gonepls = 'gonepls' + exe;

	let server = expand(cfg.get('serverPath'));
	for (const root of [gorootSetting, envRoot]) {
		if (!server && root && isFile(path.join(root, 'bin', gonepls))) {
			server = path.join(root, 'bin', gonepls);
		}
	}
	if (!server) {
		server = onPath(gonepls);
	}
	if (!server) {
		server = installRoots().map((r) => path.join(r, 'bin', gonepls)).find(isFile);
	}
	// gonepls runs go list, which must be GONE's go: without a setting, the
	// toolchain gonepls came with wins over a GOROOT of some other Go.
	const goroot = gorootSetting || toolchainOf(server) || envRoot;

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
			: 'Gone: gonepls not found: install GONE, or set "gone.goroot" or "gone.serverPath".';
		output.appendLine(msg);
		// Like the Go extension with gopls: offer to install it. A GONE
		// installation ships gonepls in its bin/; a checkout of the GONE
		// repository has its sources (tools submodule) and can build it.
		const canInstall = goroot && !config().get('serverPath') && hasServerSources(goroot);
		const actions = canInstall ? ['Install gonepls', 'Open Settings'] : ['Open Settings'];
		const hint = goroot && !canInstall && !config().get('serverPath')
			? ` A GONE installation ships it in ${path.join(goroot, 'bin')}: reinstall GONE, or set "gone.serverPath".`
			: '';
		vscode.window.showErrorMessage(msg + hint, ...actions).then((pick) => {
			if (pick === 'Install gonepls') {
				vscode.commands.executeCommand('gone.installServer');
			} else if (pick) {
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

	// gone.serveGoFiles: gonepls serves the .go files too. In a GONE
	// package the .go files use what the .gone files declare and what the
	// toolchain generates for them; only gonepls sees those, the Go
	// extension's gopls reports them as undefined.
	const serveGo = !!config().get('serveGoFiles');
	const selector = [{ scheme: 'file', language: 'gone' }];
	if (serveGo) {
		selector.push({ scheme: 'file', language: 'go' });
		output.appendLine('  serving .go files too (gone.serveGoFiles)');
		warnGoServer();
	}

	const root = firstFolder();
	const run = { command: server, args: flags, options: { env, cwd: root } };
	client = new LanguageClient(
		'gone',
		'Gone (gonepls)',
		{ run, debug: run },
		{
			documentSelector: selector,
			workspaceFolder: vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0],
			outputChannel: output,
			revealOutputChannelOn: RevealOutputChannelOn.Never,
			initializationOptions: config().get('serverSettings') || {},
			middleware,
			synchronize: {
				// A rebuild rewrites the manifest; gonepls re-reads it itself,
				// but source changes on disk must still reach the server.
				fileEvents: vscode.workspace.createFileSystemWatcher('**/*.{go,gone,mod,sum,work}'),
			},
		},
	);
	ownCommands(client);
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

// hasServerSources reports whether goroot is a checkout of the GONE
// repository with the gonepls sources (the tools submodule).
function hasServerSources(goroot) {
	return isFile(goTool(goroot)) && isFile(path.join(goroot, 'tools', 'gopls', 'gonepls', 'main.go'));
}

// warnGoServer reports the Go extension's own gopls running beside a
// gonepls that serves .go files: every .go file would be served twice.
function warnGoServer() {
	const goCfg = vscode.workspace.getConfiguration('go');
	if (!vscode.extensions.getExtension('golang.go') || goCfg.get('useLanguageServer') === false) {
		return;
	}
	vscode.window
		.showWarningMessage(
			'Gone: gonepls serves the .go files (gone.serveGoFiles), and the Go extension runs its own gopls for them too. Turn off the Go extension\'s language server in this workspace?',
			'Turn Off',
		)
		.then(async (pick) => {
			if (pick !== 'Turn Off') {
				return;
			}
			await goCfg.update('useLanguageServer', false, vscode.ConfigurationTarget.Workspace);
			const reload = await vscode.window.showInformationMessage(
				'Gone: "go.useLanguageServer" is off for this workspace; reload the window to stop the Go extension\'s gopls.',
				'Reload Window',
			);
			if (reload) {
				vscode.commands.executeCommand('workbench.action.reloadWindow');
			}
		});
}

function goTool(goroot) {
	return path.join(goroot, 'bin', 'go' + exe);
}

// runLogged runs a command, copying its output to the "Gone" channel.
function runLogged(command, args, options) {
	output.appendLine(`> ${command} ${args.join(' ')}`);
	return new Promise((resolve, reject) => {
		const p = cp.spawn(command, args, options);
		p.stdout.on('data', (d) => output.append(d.toString()));
		p.stderr.on('data', (d) => output.append(d.toString()));
		p.on('error', reject);
		p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${path.basename(command)} exited with ${code}`))));
	});
}

// installServer installs gonepls into <gone.goroot>/bin the way
// gone/scripts/install-gonepls.sh does: a local `go install ./gonepls` in
// <goroot>/tools/gopls with the toolchain's own go. Only a checkout of the
// GONE repository has these sources; a GONE installation ships gonepls in
// bin/ and is updated by reinstalling it. The fork keeps its upstream module
// paths and a replace directive, so `go install path@version` cannot fetch
// it.
async function installServer(context) {
	const { goroot } = resolve();
	if (!goroot || !isFile(goTool(goroot))) {
		const msg = 'Gone: set "gone.goroot" to the GONE toolchain to install gonepls.';
		vscode.window.showErrorMessage(msg, 'Open Settings').then((pick) => {
			if (pick) {
				vscode.commands.executeCommand('workbench.action.openSettings', 'gone.goroot');
			}
		});
		return;
	}
	const mod = path.join(goroot, 'tools', 'gopls');
	if (!hasServerSources(goroot)) {
		vscode.window.showErrorMessage(
			`Gone: no gonepls sources in ${path.join(goroot, 'tools')}. A GONE installation ships gonepls in ${path.join(goroot, 'bin')}: reinstall GONE to update it. In a checkout of the GONE repository run "git submodule update --init tools".`,
		);
		return;
	}

	const env = Object.assign({}, process.env, {
		GOROOT: goroot,
		PATH: path.join(goroot, 'bin') + path.delimiter + (process.env.PATH || ''),
		GOBIN: path.join(goroot, 'bin'),
		GOTOOLCHAIN: 'local',
		GO111MODULE: 'on',
		GOWORK: 'off',
	});
	// A running gonepls.exe cannot be replaced on Windows.
	await stop();
	output.show(true);
	try {
		await vscode.window.withProgress(
			{ location: vscode.ProgressLocation.Notification, title: 'Gone: installing gonepls' },
			() => runLogged(goTool(goroot), ['install', './gonepls'], { cwd: mod, env }),
		);
	} catch (err) {
		vscode.window.showErrorMessage(`Gone: installing gonepls failed: ${err.message} (see the "Gone" output).`);
		return;
	}
	output.appendLine(`installed ${path.join(goroot, 'bin', 'gonepls' + exe)}`);
	vscode.window.showInformationMessage('Gone: gonepls installed.');
	await start(context);
}

async function activate(context) {
	output = vscode.window.createOutputChannel('Gone');
	context.subscriptions.push(output);

	context.subscriptions.push(
		vscode.commands.registerCommand('gone.restartServer', async () => {
			await stop();
			await start(context);
		}),
		vscode.commands.registerCommand('gone.installServer', () => installServer(context)),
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

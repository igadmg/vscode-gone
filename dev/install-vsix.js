#!/usr/bin/env node
// Build gone-<version>.vsix and install it into VS Code, no Marketplace.
//
//   npm run vsix                  build and install into `code`
//   npm run vsix -- --no-install  only build the .vsix
//   npm run vsix -- --code cursor install with another CLI (code-insiders,
//                                 cursor, codium); also $GONE_VSCODE_CLI
//
// Removes earlier installs under other publisher ids (gone.gone,
// igadmg.gone): two copies would both start gonepls. Then reload the
// VS Code windows ("Developer: Reload Window").
'use strict';

const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));
const id = `${pkg.publisher}.${pkg.name}`;
const vsix = path.join(root, `${pkg.name}-${pkg.version}.vsix`);
// With shell: true the arguments are not quoted for us.
const q = (s) => (process.platform === 'win32' && /\s/.test(s) ? `"${s}"` : s);

const args = process.argv.slice(2);
const install = !args.includes('--no-install');
const ci = args.indexOf('--code');
const cli = ci >= 0 ? args[ci + 1] : process.env.GONE_VSCODE_CLI || 'code';

// npm and the editor CLIs are .cmd scripts on Windows: they need a shell.
const win = process.platform === 'win32';
function run(cmd, argv) {
	const r = spawnSync(cmd, argv, { cwd: root, stdio: 'inherit', shell: win });
	if (r.error) throw r.error;
	if (r.status !== 0) throw new Error(`${cmd} ${argv.join(' ')}: exit ${r.status}`);
}
// Throw rather than exit in run, so the finally below still restores out/.
process.on('uncaughtException', (e) => {
	console.error(e.message);
	process.exit(1);
});

if (!fs.existsSync(path.join(root, 'node_modules', '@vscode', 'vsce'))) {
	run('npm', ['ci']);
}
// vsce runs vscode:prepublish, which minifies out/extension.js; the
// repository keeps the readable bundle, so rebuild it afterwards.
try {
	run('npx', ['vsce', 'package', '--out', q(vsix)]);
} finally {
	run('npm', ['run', 'build']);
}
console.log(`built ${path.relative(process.cwd(), vsix) || vsix}`);
if (!install) process.exit(0);

let listed = [];
try {
	listed = execFileSync(cli, ['--list-extensions'], { encoding: 'utf8', shell: win })
		.split(/\r?\n/).map((s) => s.trim().toLowerCase());
} catch (e) {
	console.error(`cannot run "${cli}": install VS Code's "code" command, or pass --code <cli>`);
	console.error(`or install by hand: Extensions view, "..." menu, Install from VSIX..., ${vsix}`);
	process.exit(1);
}
for (const old of ['gone.gone', 'igadmg.gone', 'mechanicus.gone']) {
	if (old !== id.toLowerCase() && listed.includes(old)) {
		run(cli, ['--uninstall-extension', old]);
	}
}
run(cli, ['--install-extension', q(vsix), '--force']);
console.log(`installed ${id} ${pkg.version}; reload the VS Code windows`);

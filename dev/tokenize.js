// Print the TextMate scopes the Gone grammar gives every token of a file.
//
// It uses vscode-textmate and vscode-oniguruma from a VS Code installation,
// so nothing has to be installed. Run it with VS Code's own Electron as node:
//
//   ELECTRON_RUN_AS_NODE=1 "<VS Code>/code" dev/tokenize.js <file.gone> [app-dir]
//
// On Windows the executable is Code.exe; app-dir is VS Code's resources/app
// directory, by default found next to the executable (process.execPath).
// With --go the file is tokenized with VS Code's Go grammar instead, which is
// handy for comparing: on plain Go code both grammars must agree.
'use strict';

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const useGo = args.includes('--go');
const [file, appArg] = args.filter(a => a !== '--go');
if (!file) {
	console.error('usage: tokenize.js [--go] <file> [vscode-resources-app-dir]');
	process.exit(2);
}

function findApp() {
	if (appArg) return appArg;
	const exeDir = path.dirname(process.execPath);
	const candidates = [
		path.join(exeDir, 'resources', 'app'),
		path.join(exeDir, '..', 'Resources', 'app'), // macOS
	];
	// Windows builds keep resources/ under a commit-hash directory.
	for (const d of fs.readdirSync(exeDir, { withFileTypes: true })) {
		if (d.isDirectory()) candidates.push(path.join(exeDir, d.name, 'resources', 'app'));
	}
	const app = candidates.find(p => fs.existsSync(path.join(p, 'node_modules.asar')));
	if (!app) {
		console.error('VS Code resources/app not found; pass it as the second argument');
		process.exit(1);
	}
	return app;
}

const app = findApp();
const tm = require(path.join(app, 'node_modules.asar', 'vscode-textmate'));
const onig = require(path.join(app, 'node_modules.asar', 'vscode-oniguruma'));

const grammarPath = useGo
	? path.join(app, 'extensions', 'go', 'syntaxes', 'go.tmLanguage.json')
	: path.join(__dirname, '..', 'syntaxes', 'gone.tmLanguage.json');

(async () => {
	const wasm = fs.readFileSync(path.join(app, 'node_modules.asar.unpacked', 'vscode-oniguruma', 'release', 'onig.wasm'));
	await onig.loadWASM(wasm.buffer);
	const registry = new tm.Registry({
		onigLib: Promise.resolve({
			createOnigScanner: s => new onig.OnigScanner(s),
			createOnigString: s => new onig.OnigString(s),
		}),
		loadGrammar: async () => tm.parseRawGrammar(fs.readFileSync(grammarPath, 'utf8'), grammarPath),
	});
	const grammar = await registry.loadGrammar(useGo ? 'source.go' : 'source.gone');

	let state = tm.INITIAL;
	for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
		const r = grammar.tokenizeLine(line, state);
		state = r.ruleStack;
		console.log('> ' + line);
		for (const t of r.tokens) {
			const text = line.slice(t.startIndex, t.endIndex);
			if (!text.trim()) continue;
			// Drop the root scope so Go and Gone output can be diffed.
			console.log('   ' + JSON.stringify(text).padEnd(22) + ' ' + t.scopes.slice(1).join(' '));
		}
	}
})();

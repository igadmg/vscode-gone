# Gone for Visual Studio Code

Language support for `.gone` files of the GONE toolchain, a Go fork with
ECS declarations (`entity`, `query`, `world`), `bits` types, `void` and
`none`, and `//gone:` annotations.

- syntax highlighting: Go plus the GONE constructs; themes made for Go
  color `.gone` files the same way;
- snippets: `entity`, `query`, `world`, `bits`, `gone:operator`;
- **gonepls**, a gopls built for GONE: diagnostics, completion, hover, go to
  definition and references in `.gone` files;
- breakpoints in `.gone` files, debugged with the Go extension (Delve).

## Requirements

The GONE toolchain. Its installation carries gonepls in `bin/`, next to
`go`; a toolchain built from the GONE repository (`gone/scripts/rebuild.sh`)
installs it there too.

## Setup

Point the extension at the toolchain:

```jsonc
{
    "gone.goroot": "/path/to/gone"
}
```

Usually nothing needs to be set. gonepls is looked for in
`<gone.goroot>/bin`, in `$GOROOT/bin`, on `PATH`, and then where the GONE
installers put it: `Program Files\Gone` and `%LOCALAPPDATA%\Programs\Gone`
on Windows, `/usr/local/gone` on macOS, `/usr/lib/gone` on Linux, and
`~/.local/share/gone`. Without `gone.goroot` the toolchain gonepls was found
in is the one its `go list` runs. To update gonepls, update GONE.

In a checkout of the GONE repository the extension can also build gonepls,
as the Go extension installs gopls: when it is missing, it offers to run
`go install ./gonepls` with the toolchain's own `go` in
`<gone.goroot>/tools/gopls`, which puts the binary into `<gone.goroot>/bin`.
**Gone: Install/Update gonepls** does the same at any time.

### One server for `.go` and `.gone`

In a GONE package the `.go` files use what its `.gone` files declare and
what the toolchain generates for them. The Go extension's gopls does not see
either and reports them as undefined. In a GONE workspace let gonepls serve
the `.go` files too and turn off the Go extension's language server; its
debugging and test support stay:

```jsonc
{
    "gone.serveGoFiles": true,
    "go.useLanguageServer": false
}
```

With `gone.serveGoFiles` on and the Go extension's server still running, the
extension offers to turn that one off for the workspace.

gonepls finds the Go text of a `.gone` file through the overlay manifest
that every `gone build`/`gone test`/`gone generate` writes to
`<module>/.gone/overlay.json`; `gone overlay ./...` writes it without a
build. A rebuild is picked up without restarting the server.

## Settings

| Setting | Default | |
|---|---|---|
| `gone.goroot` | gonepls's toolchain, then `GOROOT` | the GONE toolchain; its `bin/` goes first on the server's `PATH` |
| `gone.serverPath` | `<gone.goroot>/bin/gonepls`, `$GOROOT/bin`, `PATH`, install locations | gonepls binary |
| `gone.overlayPath` | `<workspace>/.gone/overlay.json` | overlay manifest (`GONE_OVERLAY`) |
| `gone.serveGoFiles` | `false` | gonepls serves `.go` files too (with `go.useLanguageServer: false`) |
| `gone.serverArgs` | `[]` | extra gonepls flags, e.g. `["-rpc.trace"]` |
| `gone.serverSettings` | `{}` | gopls settings, passed as initialization options |

`${workspaceFolder}` and `${env:NAME}` work in the paths.

## Commands

- **Gone: Restart Server**
- **Gone: Install/Update gonepls**

## Debugging

Debug with a `"type": "go"` launch configuration of the Go extension; set
`"program"` to the package directory. The `go` that Delve builds with must
be the GONE one (put `<gone.goroot>/bin` first on `PATH`). Stepping into
generated code (accessors, storages) opens its text, which a build with
`-gcflags="all=-N -l"` keeps in the build cache; Delve builds this way itself.

## Notes

gonepls serves a `.gone` file as its materialized Go text. Formatting and
organizing the imports work on the source, as `gone fmt` does, so
`editor.formatOnSave` can be on. Any other edit is made only where the source
has the same text as the Go; elsewhere gonepls reports an error.

The grammar is derived from the Go grammar shipped with VS Code (MIT), and
the extension bundles `vscode-languageclient` and its dependencies (MIT,
ISC); see [NOTICE.md](NOTICE.md).

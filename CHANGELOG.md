# Changelog

## Unreleased

- `void` and `none` are highlighted as the keywords they are in `.gone`.
- NOTICE.md carries the licenses of the npm packages bundled into the
  extension.
- README: a debugger shows generated code.

## 0.0.2

- Breakpoints in `.gone` files (`contributes.breakpoints`); debugging goes
  through the Go extension and Delve.

## 0.0.1

First release.

- Syntax highlighting of `.gone` files: Go plus `entity`, `query`, `world`,
  `bits` and `//gone:` directives; themes made for Go color them as Go.
- Snippets: `entity`, `query`, `world`, `bits`, `gone:operator`.
- The gonepls language server for `.gone` files, and for `.go` files of GONE
  workspaces with `gone.serveGoFiles`.
- gonepls is found in the GONE toolchain (`gone.goroot`, `GOROOT`, `PATH`,
  the GONE install locations); in a checkout of the GONE repository
  **Gone: Install/Update gonepls** builds it.

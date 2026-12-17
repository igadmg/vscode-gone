# Changelog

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

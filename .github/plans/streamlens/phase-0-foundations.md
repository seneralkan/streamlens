# Phase 0 — Foundations & Scaffolding

**Goal:** Establish the monorepo foundation, build pipeline, messaging infrastructure,
and open-source project files on which all phases will be built.

**Dependency:** None (starting phase)

## Scope
- Monorepo iskeleti: extension host (`src/`) + `webview-ui/` (Vite React-TS) + `shared/`.
- `package.json` manifest:
  - Activity Bar container (`streamlens`), view container, and view scaffolding.
  - Command scaffolding (`streamlens.addCluster`, `streamlens.refresh`, …).
  - `contributes.configuration` settings scaffolding.
- Frontend stack: Tailwind setup + VS Code theme token → CSS variable bridge
  (theme-aware components using `var(--vscode-*)`).
- Typed messaging bus: `{command, payload}` message contracts under `shared/`; types
  shared by both the host and webview.
- Webview host util: CSP + per-load nonce + frozen asset (`assets/index.js`, `index.css`),
  `asWebviewUri`, `localResourceRoots` → `webview-ui/dist`.
- Connection/config storage layer: cluster configs in global/workspace state; credentials
  in `SecretStorage`.
- Dev tooling: esbuild/tsc (host build), ESLint + Prettier, test runner (vitest/mocha),
  `.vscode/launch.json` (F5 → Extension Development Host).
- Open-source files: MIT `LICENSE`, `README`, `CONTRIBUTING`, `CODE_OF_CONDUCT`, issue/PR
  templates, `.gitignore`.

## Deliverables
- A `streamlens.showPanel` command that opens an empty but functional webview panel.
- An Extension Dev Host launched by `npm run build` (webview) + F5.
- Shared message type definitions and one example round-trip message (ping/pong).

## Acceptance Criteria
- [x] The extension loads with F5, and the StreamLens icon appears in the Activity Bar.
- [x] The example webview panel renders successfully with CSP+nonce (not blank).
- [x] The webview → host → webview ping/pong message works with type safety.
- [x] Lint and build commands pass cleanly.
- [x] Open-source files (LICENSE/README/CONTRIBUTING) are present.

## Risks / Notes
- Vite asset names must be frozen; hashed names break URI mapping.
- Colors must not be hardcoded when building the theme bridge with Tailwind.

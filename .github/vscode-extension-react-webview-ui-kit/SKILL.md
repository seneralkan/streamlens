---
name: vscode-extension-react-webview-ui-kit
description: "Use when building a VS Code extension with a React webview UI using Microsoft's @vscode/webview-ui-toolkit. Invoke for scaffolding webview projects, Vite bundling for webviews, theme-aware UI components, and extension<->webview messaging."
license: MIT
metadata:
  version: "1.0.0"
  domain: vscode-extension
  triggers: VS Code extension, webview, React webview, webview-ui-toolkit, VSCodeButton, acquireVsCodeApi, postMessage, Content Security Policy webview, Vite webview
  role: specialist
  scope: implementation
  output-format: code
---

# VS Code Extension — React & Webview UI Toolkit Integration

Architectural blueprint and code templates for integrating **React** with Microsoft's official **@vscode/webview-ui-toolkit**. This setup ensures the extension UI automatically conforms to VS Code's active color themes and design language.

## When to Use This Skill

- Scaffolding a VS Code extension that renders a React-based webview
- Bundling a webview frontend with Vite and predictable asset names
- Building theme-aware UI with native-looking toolkit components
- Establishing bidirectional messaging between the extension host and the webview
- Securing a webview with a strict Content Security Policy (CSP) and nonces

## Core Workflow

1. **Scaffold** — Create the extension shell plus a `webview-ui/` React project (monorepo layout)
2. **Configure** — Freeze Vite output filenames so the extension can reliably serve assets
3. **Build UI** — Compose the interface with `@vscode/webview-ui-toolkit/react` components
4. **Wire messaging** — Exchange messages between React and the extension via `postMessage`
5. **Secure & serve** — Inject compiled assets through a CSP-locked HTML shell using nonces
6. **Build & run** — Compile the React bundle, then launch the Extension Development Host

## Reference Guide

Load detailed guidance based on context:

| Topic | Reference | Load When |
|-------|-----------|-----------|
| Project Structure | `references/project-structure.md` | Directory layout, monorepo separation of backend/frontend |
| Setup & Configuration | `references/setup.md` | Initializing the React project, installing deps, Vite config |
| React UI Component | `references/react-ui.md` | Building the webview UI with toolkit components and state |
| Extension Shell | `references/extension-shell.md` | Registering commands, creating the panel, CSP/nonce HTML |
| Messaging | `references/messaging.md` | Bidirectional communication via `postMessage`/`onDidReceiveMessage` |
| Build & Run | `references/build-and-run.md` | Compiling the bundle and launching the Extension Dev Host |

## Constraints

### MUST DO
- Freeze Vite output asset filenames so backend URI mapping stays predictable
- Enable scripts only via `enableScripts: true` and scope `localResourceRoots` to `dist`
- Serve webview assets through `webview.asWebviewUri(...)` — never hardcode paths
- Apply a strict Content Security Policy with a per-load `nonce` for scripts
- Read theme colors from CSS variables (e.g. `var(--vscode-foreground)`)

### MUST NOT
- Do not load remote scripts or inline scripts without a nonce
- Do not reference build assets by hashed names
- Do not assume `acquireVsCodeApi()` exists — guard it for local browser testing

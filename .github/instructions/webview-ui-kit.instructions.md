---
applyTo: "**"
---

When the task is related to VS Code extensions, React webviews, or @vscode/webview-ui-toolkit, follow the repository skill set at:

- .github/vscode-extension-react-webview-ui-kit/SKILL.md
- .github/vscode-extension-react-webview-ui-kit/references/project-structure.md
- .github/vscode-extension-react-webview-ui-kit/references/setup.md
- .github/vscode-extension-react-webview-ui-kit/references/react-ui.md
- .github/vscode-extension-react-webview-ui-kit/references/extension-shell.md
- .github/vscode-extension-react-webview-ui-kit/references/messaging.md
- .github/vscode-extension-react-webview-ui-kit/references/build-and-run.md

Required behavior:

- Keep extension host and webview responsibilities separated.
- Prefer predictable webview asset file names in build output.
- Use nonce + strict CSP for webview HTML.
- Use structured message contracts for extension <-> webview communication.
- Preserve existing project conventions unless the user explicitly asks otherwise.

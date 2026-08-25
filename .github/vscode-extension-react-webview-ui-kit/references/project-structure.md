# Project Directory Structure

A typical VS Code extension with a React webview operates like a monorepo, separating the core extension code (Backend) from the React application (Frontend):

```text
my-vscode-extension/
├── src/
│   └── extension.ts          # Extension Entry Point (Node.js / VS Code API)
├── webview-ui/               # React Project Root (Frontend)
│   ├── src/
│   │   ├── App.tsx           # React UI with VS Code components
│   │   └── main.tsx
│   ├── vite.config.ts        # Output bundle configuration
│   └── package.json
├── package.json              # Extension manifests and global script tasks
└── README.md
```

## Rationale

- **`src/`** holds the Node.js extension host code that has access to the full VS Code API.
- **`webview-ui/`** is a self-contained React application that is bundled separately and rendered inside a webview panel.
- The two halves communicate only through message passing (see `messaging.md`); they never share a runtime.

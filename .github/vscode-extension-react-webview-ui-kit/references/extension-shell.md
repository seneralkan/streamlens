# Core Extension Shell (`src/extension.ts`)

This Node.js module opens the container window, injects compiled assets safely using a custom Content Security Policy (CSP), and handles state operations transmitted from React:

```typescript
import * as vscode from 'vscode';
import * as path from 'path';

export function activate(context: vscode.ExtensionContext) {
    let disposable = vscode.commands.registerCommand('vscode-react-toolkit.showPanel', () => {
        const panel = vscode.window.createWebviewPanel(
            'reactWebview',
            'React Toolkit Panel',
            vscode.ViewColumn.One,
            {
                enableScripts: true, // Enables JavaScript runtime in the webview
                localResourceRoots: [
                    vscode.Uri.file(path.join(context.extensionPath, 'webview-ui', 'dist'))
                ]
            }
        );

        panel.webview.html = getWebviewContent(panel.webview, context.extensionUri);

        // Subscribing to event listeners catching messages from React
        panel.webview.onDidReceiveMessage(
            message => {
                switch (message.command) {
                    case 'saveTask':
                        vscode.window.showInformationMessage(`Task Received: ${message.payload.taskName}`);
                        // File system changes, workspace tracking, or external API actions go here
                        return;
                    case 'showError':
                        vscode.window.showErrorMessage(message.text);
                        return;
                }
            },
            undefined,
            context.subscriptions
        );
    });

    context.subscriptions.push(disposable);
}

function getWebviewContent(webview: vscode.Webview, extensionUri: vscode.Uri): string {
    const scriptUri = webview.asWebviewUri(
        vscode.Uri.joinPath(extensionUri, 'webview-ui', 'dist', 'assets', 'index.js')
    );
    const styleUri = webview.asWebviewUri(
        vscode.Uri.joinPath(extensionUri, 'webview-ui', 'dist', 'assets', 'index.css')
    );
    const nonce = getNonce();

    // Returning isolated web runtime using tight Content Security Policy (CSP) headers
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}'; font-src ${webview.cspSource};">
    <link rel="stylesheet" type="text/css" href="${styleUri}">
    <title>React Toolkit Panel</title>
</head>
<body>
    <div id="root"></div>
    <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}

function getNonce() {
    let text = '';
    const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    for (let i = 0; i < 32; i++) {
        text += possible.charAt(Math.floor(Math.random() * possible.length));
    }
    return text;
}

export function deactivate() {}
```

## Security Notes

- `enableScripts: true` is required to run the React bundle, but pair it with a tight CSP.
- `localResourceRoots` restricts which files the webview may load — scope it to the `dist` output.
- A fresh `nonce` per render allows exactly the intended `<script>` to execute and blocks injected scripts.
- Always resolve asset URLs through `webview.asWebviewUri(...)`; raw file paths will not load inside the webview sandbox.

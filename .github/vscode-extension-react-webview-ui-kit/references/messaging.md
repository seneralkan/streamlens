# Bidirectional Messaging

The React webview and the extension host run in isolated contexts and communicate only through message passing.

## Webview → Extension

Inside the React app, obtain the API once and post messages:

```tsx
const vscode = acquireVsCodeApi();

vscode.postMessage({
  command: 'saveTask',
  payload: { taskName, description, priority, isUrgent }
});
```

On the extension host, subscribe with `onDidReceiveMessage`:

```typescript
panel.webview.onDidReceiveMessage(
  message => {
    switch (message.command) {
      case 'saveTask':
        vscode.window.showInformationMessage(`Task Received: ${message.payload.taskName}`);
        return;
      case 'showError':
        vscode.window.showErrorMessage(message.text);
        return;
    }
  },
  undefined,
  context.subscriptions
);
```

## Extension → Webview

Send messages from the host to the React app:

```typescript
panel.webview.postMessage({ command: 'refresh', data: latestState });
```

Receive them in React by listening to the `message` event:

```tsx
import { useEffect } from 'react';

useEffect(() => {
  const handler = (event: MessageEvent) => {
    const message = event.data;
    switch (message.command) {
      case 'refresh':
        // update local state from message.data
        break;
    }
  };
  window.addEventListener('message', handler);
  return () => window.removeEventListener('message', handler);
}, []);
```

## Conventions

- Use a consistent `{ command, payload }` message shape on both sides.
- Namespace commands clearly (`saveTask`, `showError`, `refresh`) to keep the switch statements readable.
- Validate incoming payloads on the extension host before acting on them.

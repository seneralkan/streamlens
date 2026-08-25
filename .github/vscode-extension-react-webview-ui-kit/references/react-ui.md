# React UI Component (`webview-ui/src/App.tsx`)

This frontend component renders native-looking form elements and establishes bidirectional communication with the backend shell using `postMessage`:

```tsx
import React, { useState } from 'react';
import { 
  VSCodeButton, 
  VSCodeTextField, 
  VSCodeTextArea,
  VSCodeDivider,
  VSCodeDropdown,
  VSCodeOption,
  VSCodeCheckbox
} from "@vscode/webview-ui-toolkit/react";

// Webview API definition exposed by the VS Code shell environment
declare function acquireVsCodeApi(): {
  postMessage(message: any): void;
};

let vscode: any;
try {
  vscode = acquireVsCodeApi();
} catch (e) {
  // Graceful fallback for local browser testing outside of VS Code
  vscode = { postMessage: (msg: any) => console.log("Mock postMessage execution:", msg) };
}

export default function App() {
  const [taskName, setTaskName] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState("medium");
  const [isUrgent, setIsUrgent] = useState(false);

  const handleSubmit = () => {
    if (!taskName.trim()) {
      vscode.postMessage({ command: 'showError', text: 'Task Name cannot be blank!' });
      return;
    }
    vscode.postMessage({ 
      command: 'saveTask', 
      payload: { taskName, description, priority, isUrgent } 
    });
  };

  return (
    <div style={{ padding: "15px", display: "flex", flexDirection: "column", gap: "15px" }}>
      <div>
        <h2 style={{ margin: "0 0 5px 0" }}>Extension Control Panel</h2>
        <p style={{ color: "var(--vscode-descriptionForeground)", margin: 0, fontSize: "12px" }}>
          Powered by React and the native Webview UI Toolkit.
        </p>
      </div>
      
      <VSCodeDivider />

      <VSCodeTextField value={taskName} onInput={(e: any) => setTaskName(e.target.value)} style={{ width: "100%" }}>
        Task Name
      </VSCodeTextField>

      <VSCodeTextArea value={description} onInput={(e: any) => setDescription(e.target.value)} rows={4} style={{ width: "100%" }}>
        Detailed Description
      </VSCodeTextArea>

      <div style={{ display: "flex", gap: "20px", alignItems: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
          <label style={{ fontSize: "12px", color: "var(--vscode-foreground)" }}>Priority Level</label>
          <VSCodeDropdown value={priority} onChange={(e: any) => setPriority(e.target.value)}>
            <VSCodeOption value="low">Low</VSCodeOption>
            <VSCodeOption value="medium">Medium</VSCodeOption>
            <VSCodeOption value="high">High</VSCodeOption>
          </VSCodeDropdown>
        </div>

        <VSCodeCheckbox checked={isUrgent} onChange={(e: any) => setIsUrgent(e.target.checked)} style={{ marginTop: "18px" }}>
          Mark as Urgent
        </VSCodeCheckbox>
      </div>

      <VSCodeDivider />

      <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
        <VSCodeButton appearance="secondary" onClick={() => setTaskName("")}>Clear Form</VSCodeButton>
        <VSCodeButton appearance="primary" onClick={handleSubmit}>Save Configuration</VSCodeButton>
      </div>
    </div>
  );
}
```

## Notes

- Toolkit components (`VSCodeButton`, `VSCodeTextField`, etc.) inherit VS Code's active theme automatically — no manual styling of colors is required.
- Prefer CSS variables such as `var(--vscode-foreground)` and `var(--vscode-descriptionForeground)` for custom text so it stays theme-aware.
- Guard `acquireVsCodeApi()` in a `try/catch` so the UI can also run in a plain browser during development.

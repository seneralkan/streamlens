import type {
  HostToWebviewMessage,
  WebviewToHostMessage,
} from "../../shared/messaging";

interface VsCodeApi {
  postMessage(message: WebviewToHostMessage): void;
  getState<T>(): T | undefined;
  setState<T>(state: T): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

// Acquire the API once. Fall back to a console-logging mock so the UI can also
// run in a plain browser during development (outside the VS Code webview).
let api: VsCodeApi;
try {
  api = acquireVsCodeApi();
} catch {
  api = {
    postMessage: (message) => console.log("[mock postMessage]", message),
    getState: () => undefined,
    setState: () => undefined,
  };
}

export const vscode = api;

/** Type-safe subscription to messages coming from the extension host. */
export function onHostMessage(
  handler: (message: HostToWebviewMessage) => void
): () => void {
  const listener = (event: MessageEvent<HostToWebviewMessage>) =>
    handler(event.data);
  window.addEventListener("message", listener);
  return () => window.removeEventListener("message", listener);
}

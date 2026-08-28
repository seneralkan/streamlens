import "@testing-library/jest-dom/vitest";
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

/**
 * Shared setup for webview component tests:
 * - jest-dom matchers (toBeInTheDocument, …)
 * - unmounts rendered trees after every test
 * - stubs the VS Code webview API (`acquireVsCodeApi`) so components that post
 *   messages render without the real host. `postedMessages` records outbound
 *   messages for assertions.
 */

export const postedMessages: unknown[] = [];

const api = {
  postMessage: (message: unknown) => {
    postedMessages.push(message);
  },
  getState: () => undefined,
  setState: () => undefined,
};

// The webview `vscode` wrapper calls acquireVsCodeApi() at import time.
(globalThis as unknown as { acquireVsCodeApi: () => typeof api }).acquireVsCodeApi =
  () => api;

// jsdom does not implement scrollIntoView; several views call it.
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = vi.fn();
}

afterEach(() => {
  cleanup();
  postedMessages.length = 0;
});

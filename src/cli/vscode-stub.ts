/**
 * Minimal stand-in for the VS Code extension API used by `src/` modules under
 * Node-based tests. Only the surface the Kafka/serialization service layer
 * touches is implemented: `l10n.t` for message formatting.
 */

/** Formats a template with `{0}`, `{1}`… placeholders, mirroring vscode.l10n.t. */
function t(message: string, ...args: unknown[]): string {
  return message.replace(/\{(\d+)\}/g, (match, index: string) => {
    const value = args[Number(index)];
    return value === undefined ? match : String(value);
  });
}

export const l10n = { t };

// Enough of the namespace shape that `import * as vscode` and named imports
// both resolve. Extend as tests exercise more of the API.
export default { l10n };

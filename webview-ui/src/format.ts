/** Display formatters shared by the stream (consumer/producer) screens. */

/** Collapses whitespace and truncates a payload for a single table row. */
export function preview(text: string | null): string {
  if (text === null) {
    return "null";
  }
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > 300 ? oneLine.slice(0, 300) + "…" : oneLine;
}

/** Formats a Kafka millisecond timestamp (string) as local date-time. */
export function formatTs(ts: string): string {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) {
    return "—";
  }
  return new Date(n).toLocaleString();
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatElapsed(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}m ${rem}s` : `${rem}s`;
}

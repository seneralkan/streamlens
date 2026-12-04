/** Display formatters shared by the stream (consumer/producer) screens. */

import { DESERIALIZER_LABELS, type DeserializerId } from "../../shared/message";
import type { TranslateFn } from "./i18n";

/** Picker label for a (de)serializer; only "auto" is a translatable word. */
export function serdeLabel(id: DeserializerId, t: TranslateFn): string {
  return id === "auto" ? t("serde.auto") : DESERIALIZER_LABELS[id];
}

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

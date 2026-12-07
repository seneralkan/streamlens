const MAX_FIELD_CHARS = 4000;

/** Masks values under sensitive keys (case-insensitive) anywhere in a JSON tree. */
export function redact(value: unknown, keys: Set<string>): unknown {
  if (Array.isArray(value)) {
    return value.map((v) => redact(v, keys));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        keys.has(k.toLowerCase()) ? "[redacted]" : redact(v, keys),
      ])
    );
  }
  return value;
}

/** Decoded text → JSON when it parses (so redaction can see keys), truncated otherwise. */
export function field(text: string | null, keys: Set<string>): unknown {
  if (text === null) {
    return null;
  }
  try {
    const out = JSON.stringify(redact(JSON.parse(text), keys));
    return out.length > MAX_FIELD_CHARS ? out.slice(0, MAX_FIELD_CHARS) + "…[truncated]" : JSON.parse(out);
  } catch {
    return text.length > MAX_FIELD_CHARS ? text.slice(0, MAX_FIELD_CHARS) + "…[truncated]" : text;
  }
}

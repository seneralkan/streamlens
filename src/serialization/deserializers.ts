import { l10n } from "vscode";
import type { DecodedField, DeserializerId } from "../../shared/message";

/**
 * Options carrying optional schema material for schema-based deserializers.
 * Ignored by the simple text/binary deserializers.
 */
export interface DecodeContext {
  /** Avro schema (JSON) or Protobuf .proto source text. */
  schema?: string;
  /** Fully-qualified Protobuf message type name. */
  protoType?: string;
}

/** A deserializer turns a raw Kafka buffer into a displayable field. */
export interface Deserializer {
  id: DeserializerId;
  decode(buffer: Buffer, ctx: DecodeContext): DecodedField;
}

/** Returns true when the buffer looks like printable UTF-8 text. */
function looksPrintable(buffer: Buffer): boolean {
  const text = buffer.toString("utf8");
  // Reject if the round-trip loses bytes (invalid UTF-8).
  if (Buffer.byteLength(text, "utf8") !== buffer.length) {
    return false;
  }
  // Allow tab/newline/carriage-return; reject other control characters.
  // eslint-disable-next-line no-control-regex
  return !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text);
}

const stringDeserializer: Deserializer = {
  id: "string",
  decode: (buffer) => ({ text: buffer.toString("utf8"), format: "string" }),
};

const hexDeserializer: Deserializer = {
  id: "hex",
  decode: (buffer) => ({ text: buffer.toString("hex"), format: "hex" }),
};

const base64Deserializer: Deserializer = {
  id: "base64",
  decode: (buffer) => ({ text: buffer.toString("base64"), format: "base64" }),
};

const jsonDeserializer: Deserializer = {
  id: "json",
  decode: (buffer) => {
    const raw = buffer.toString("utf8");
    try {
      const parsed = JSON.parse(raw);
      return { text: JSON.stringify(parsed, null, 2), format: "json" };
    } catch (err) {
      return {
        text: raw,
        format: "string",
        error: l10n.t("Failed to parse JSON: {0}", toMessage(err)),
      };
    }
  },
};

const autoDeserializer: Deserializer = {
  id: "auto",
  decode: (buffer) => {
    // Try JSON first, then printable UTF-8, then fall back to hex.
    const raw = buffer.toString("utf8");
    const trimmed = raw.trim();
    if (trimmed.length > 0 && (trimmed[0] === "{" || trimmed[0] === "[")) {
      try {
        const parsed = JSON.parse(trimmed);
        return { text: JSON.stringify(parsed, null, 2), format: "json" };
      } catch {
        // fall through
      }
    }
    if (looksPrintable(buffer)) {
      return { text: raw, format: "string" };
    }
    return { text: buffer.toString("hex"), format: "hex" };
  },
};

/** The deserializers that need no external schema. */
export const CORE_DESERIALIZERS: Record<string, Deserializer> = {
  string: stringDeserializer,
  hex: hexDeserializer,
  base64: base64Deserializer,
  json: jsonDeserializer,
  auto: autoDeserializer,
};

export function toMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

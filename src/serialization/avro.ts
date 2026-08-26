import * as avro from "avsc";
import { l10n } from "vscode";
import type { DecodedField } from "../../shared/message";
import type { DecodeContext, Deserializer } from "./deserializers";
import { toMessage } from "./deserializers";

/**
 * Avro deserializer. Requires an Avro schema (JSON) supplied via the decode
 * context. Handles both raw Avro payloads and Confluent-framed payloads
 * (a 0x00 magic byte followed by a 4-byte schema id), stripping the 5-byte
 * header when present.
 */

/** Compiled Avro types are cached by their schema source to avoid re-parsing. */
const typeCache = new Map<string, avro.Type>();

function getType(schema: string): avro.Type {
  const cached = typeCache.get(schema);
  if (cached) {
    return cached;
  }
  const type = avro.Type.forSchema(JSON.parse(schema));
  typeCache.set(schema, type);
  return type;
}

/** Strips the Confluent 5-byte header (magic 0x00 + schema id) if present. */
function stripConfluentHeader(buffer: Buffer): Buffer {
  if (buffer.length >= 5 && buffer[0] === 0x00) {
    return buffer.subarray(5);
  }
  return buffer;
}

export const avroDeserializer: Deserializer = {
  id: "avro",
  decode: (buffer: Buffer, ctx: DecodeContext): DecodedField => {
    if (!ctx.schema || ctx.schema.trim() === "") {
      return {
        text: buffer.toString("hex"),
        format: "hex",
        error: l10n.t("Avro schema is required."),
      };
    }
    try {
      const type = getType(ctx.schema);
      const payload = stripConfluentHeader(buffer);
      const decoded = type.fromBuffer(payload);
      return { text: JSON.stringify(decoded, null, 2), format: "avro" };
    } catch (err) {
      return {
        text: buffer.toString("hex"),
        format: "hex",
        error: l10n.t("Failed to decode Avro: {0}", toMessage(err)),
      };
    }
  },
};

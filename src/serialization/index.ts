import * as avro from "avsc";
import { l10n } from "vscode";
import type {
  ConsumedMessage,
  DecodedField,
  DeserializerId,
} from "../../shared/message";
import type { SchemaType } from "../../shared/schema";
import type { KafkaMessage } from "kafkajs";
import {
  CORE_DESERIALIZERS,
  type DecodeContext,
  type Deserializer,
  toMessage,
} from "./deserializers";
import { avroDeserializer } from "./avro";
import { protobufDeserializer } from "./protobuf";
import {
  collectMessageTypes,
  parseProto,
  readMessageIndexes,
} from "./confluentProto";

/** Resolves a Confluent schema id to its schema text + type (from a registry). */
export type SchemaResolver = (
  id: number
) => Promise<{ schema: string; schemaType: SchemaType } | undefined>;

/** All available deserializers keyed by id. */
const DESERIALIZERS: Record<string, Deserializer | undefined> = {
  ...CORE_DESERIALIZERS,
  avro: avroDeserializer,
  protobuf: protobufDeserializer,
};

/** Decodes a single buffer with the chosen deserializer. */
export function decodeField(
  buffer: Buffer | null,
  id: DeserializerId,
  ctx: DecodeContext
): DecodedField {
  if (buffer === null) {
    return { text: null, format: "null" };
  }
  const deserializer = DESERIALIZERS[id] ?? CORE_DESERIALIZERS.auto;
  return deserializer.decode(buffer, ctx);
}

/** Decodes headers (values are buffers/strings) into printable strings. */
function decodeHeaders(
  headers: KafkaMessage["headers"]
): { key: string; value: string }[] {
  if (!headers) {
    return [];
  }
  const result: { key: string; value: string }[] = [];
  for (const [key, raw] of Object.entries(headers)) {
    if (raw == null) {
      result.push({ key, value: "" });
    } else if (Array.isArray(raw)) {
      result.push({
        key,
        value: raw.map((v) => bufferOrStringToText(v)).join(", "),
      });
    } else {
      result.push({ key, value: bufferOrStringToText(raw) });
    }
  }
  return result;
}

function bufferOrStringToText(value: Buffer | string): string {
  return Buffer.isBuffer(value) ? value.toString("utf8") : String(value);
}

/** Context selecting key/value schema material for a decode pass. */
export interface MessageDecodeContext {
  keyDeserializer: DeserializerId;
  valueDeserializer: DeserializerId;
  keyCtx: DecodeContext;
  valueCtx: DecodeContext;
}

/** Decodes a raw Kafka message into a display-ready ConsumedMessage. */
export function decodeMessage(
  partition: number,
  message: KafkaMessage,
  ctx: MessageDecodeContext
): ConsumedMessage {
  const key = decodeField(message.key, ctx.keyDeserializer, ctx.keyCtx);
  const value = decodeField(message.value, ctx.valueDeserializer, ctx.valueCtx);
  const size =
    (message.key?.length ?? 0) + (message.value?.length ?? 0);
  return {
    partition,
    offset: message.offset,
    timestamp: message.timestamp,
    key,
    value,
    headers: decodeHeaders(message.headers),
    size,
  };
}

/** True when either field uses the registry auto deserializer. */
export function needsSchemaRegistry(ctx: MessageDecodeContext): boolean {
  return (
    ctx.keyDeserializer === "schema-registry" ||
    ctx.valueDeserializer === "schema-registry"
  );
}

/**
 * Decodes a single Confluent wire-format field (magic 0x00 + 4-byte schema id)
 * by resolving the schema from a registry. Falls back to auto/hex when the
 * buffer is not framed or the schema id cannot be resolved.
 */
async function decodeRegistryField(
  buffer: Buffer | null,
  resolve: SchemaResolver
): Promise<DecodedField> {
  if (buffer === null) {
    return { text: null, format: "null" };
  }
  if (buffer.length < 5 || buffer[0] !== 0x00) {
    // Not Confluent-framed — best-effort automatic decode.
    return decodeField(buffer, "auto", {});
  }
  const id = buffer.readUInt32BE(1);
  const resolved = await resolve(id);
  if (!resolved) {
    return {
      text: buffer.toString("hex"),
      format: "hex",
      error: l10n.t("Schema id {0} not found in the registry.", String(id)),
    };
  }
  const payload = buffer.subarray(5);
  try {
    if (resolved.schemaType === "AVRO") {
      const type = avro.Type.forSchema(JSON.parse(resolved.schema));
      return {
        text: JSON.stringify(type.fromBuffer(payload), null, 2),
        format: "avro",
      };
    }
    if (resolved.schemaType === "JSON") {
      const parsed = JSON.parse(payload.toString("utf8"));
      return { text: JSON.stringify(parsed, null, 2), format: "json" };
    }
    if (resolved.schemaType === "PROTOBUF") {
      const root = parseProto(resolved.schema);
      const types = collectMessageTypes(root);
      if (types.length === 0) {
        return {
          text: payload.toString("hex"),
          format: "hex",
          error: l10n.t("Protobuf schema has no message types."),
        };
      }
      const { indexes, length } = readMessageIndexes(payload);
      const type = types[indexes[0]] ?? types[0];
      const decoded = type.decode(payload.subarray(length));
      const obj = type.toObject(decoded, {
        longs: String,
        bytes: String,
        defaults: true,
        arrays: true,
        objects: true,
      });
      return { text: JSON.stringify(obj, null, 2), format: "protobuf" };
    }
    return {
      text: payload.toString("hex"),
      format: "hex",
      error: l10n.t(
        "Unsupported schema type for decode: {0}",
        resolved.schemaType
      ),
    };
  } catch (err) {
    return {
      text: buffer.toString("hex"),
      format: "hex",
      error: toMessage(err),
    };
  }
}

/**
 * Async variant of {@link decodeMessage} that resolves Confluent-framed fields
 * from a Schema Registry when the "schema-registry" deserializer is selected.
 * Non-registry fields fall back to the synchronous decode.
 */
export async function decodeMessageAsync(
  partition: number,
  message: KafkaMessage,
  ctx: MessageDecodeContext,
  resolve: SchemaResolver
): Promise<ConsumedMessage> {
  const key =
    ctx.keyDeserializer === "schema-registry"
      ? await decodeRegistryField(message.key, resolve)
      : decodeField(message.key, ctx.keyDeserializer, ctx.keyCtx);
  const value =
    ctx.valueDeserializer === "schema-registry"
      ? await decodeRegistryField(message.value, resolve)
      : decodeField(message.value, ctx.valueDeserializer, ctx.valueCtx);
  const size = (message.key?.length ?? 0) + (message.value?.length ?? 0);
  return {
    partition,
    offset: message.offset,
    timestamp: message.timestamp,
    key,
    value,
    headers: decodeHeaders(message.headers),
    size,
  };
}

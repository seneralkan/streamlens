import type {
  ConsumedMessage,
  DecodedField,
  DeserializerId,
} from "../../shared/message";
import type { KafkaMessage } from "kafkajs";
import {
  CORE_DESERIALIZERS,
  type DecodeContext,
  type Deserializer,
} from "./deserializers";
import { avroDeserializer } from "./avro";
import { protobufDeserializer } from "./protobuf";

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

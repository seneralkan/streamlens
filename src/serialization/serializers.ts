import * as avro from "avsc";
import * as protobuf from "protobufjs";
import { l10n } from "vscode";
import type { DeserializerId } from "../../shared/message";
import type { DecodeContext } from "./deserializers";
import { toMessage } from "./deserializers";

/**
 * Serializers (encoders) mirroring the deserializers. Each turns editor text
 * into a Kafka buffer. Schema-based encoders (avro/protobuf) use the same
 * DecodeContext shape for schema material.
 */

export interface Serializer {
  id: DeserializerId;
  /** Encodes text to a Buffer. Returns null when text is empty (null key). */
  encode(text: string, ctx: DecodeContext): Buffer | null;
}

const stringSerializer: Serializer = {
  id: "string",
  encode: (text) => (text === "" ? null : Buffer.from(text, "utf8")),
};

const jsonSerializer: Serializer = {
  id: "json",
  encode: (text) => {
    if (text.trim() === "") {
      return null;
    }
    // Validate the JSON but send the original text bytes.
    JSON.parse(text);
    return Buffer.from(text, "utf8");
  },
};

const hexSerializer: Serializer = {
  id: "hex",
  encode: (text) => {
    const clean = text.replace(/\s+/g, "");
    if (clean === "") {
      return null;
    }
    if (!/^[0-9a-fA-F]*$/.test(clean) || clean.length % 2 !== 0) {
      throw new Error(
        l10n.t("Invalid hex (must have an even number of hex characters).")
      );
    }
    return Buffer.from(clean, "hex");
  },
};

const base64Serializer: Serializer = {
  id: "base64",
  encode: (text) => (text.trim() === "" ? null : Buffer.from(text, "base64")),
};

const autoSerializer: Serializer = {
  id: "auto",
  encode: (text) => (text === "" ? null : Buffer.from(text, "utf8")),
};

const avroTypeCache = new Map<string, avro.Type>();
const avroSerializer: Serializer = {
  id: "avro",
  encode: (text, ctx) => {
    if (!ctx.schema || ctx.schema.trim() === "") {
      throw new Error(l10n.t("Avro schema is required."));
    }
    if (text.trim() === "") {
      return null;
    }
    let type = avroTypeCache.get(ctx.schema);
    if (!type) {
      type = avro.Type.forSchema(JSON.parse(ctx.schema));
      avroTypeCache.set(ctx.schema, type);
    }
    return type.toBuffer(JSON.parse(text));
  },
};

const protoRootCache = new Map<string, protobuf.Root>();
const protobufSerializer: Serializer = {
  id: "protobuf",
  encode: (text, ctx) => {
    if (!ctx.schema || ctx.schema.trim() === "") {
      throw new Error(l10n.t("Protobuf .proto schema is required."));
    }
    if (!ctx.protoType || ctx.protoType.trim() === "") {
      throw new Error(l10n.t("Protobuf message type is required."));
    }
    if (text.trim() === "") {
      return null;
    }
    let root = protoRootCache.get(ctx.schema);
    if (!root) {
      root = protobuf.parse(ctx.schema, { keepCase: true }).root;
      protoRootCache.set(ctx.schema, root);
    }
    const type = root.lookupType(ctx.protoType.trim());
    const message = type.create(JSON.parse(text));
    return Buffer.from(type.encode(message).finish());
  },
};

const SERIALIZERS: Record<string, Serializer | undefined> = {
  string: stringSerializer,
  json: jsonSerializer,
  hex: hexSerializer,
  base64: base64Serializer,
  auto: autoSerializer,
  avro: avroSerializer,
  protobuf: protobufSerializer,
};

/** Encodes text with the chosen serializer. Throws on invalid input. */
export function encodeField(
  text: string,
  id: DeserializerId,
  ctx: DecodeContext
): Buffer | null {
  const serializer = SERIALIZERS[id] ?? autoSerializer;
  return serializer.encode(text, ctx);
}

export { toMessage };

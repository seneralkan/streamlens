import * as avro from "avsc";
import * as protobuf from "protobufjs";
import { l10n } from "vscode";
import type { DeserializerId } from "../../shared/message";
import type { SchemaType } from "../../shared/schema";
import type { DecodeContext } from "./deserializers";
import { toMessage } from "./deserializers";
import {
  collectMessageTypes,
  encodeMessageIndexes,
  parseProto,
} from "./confluentProto";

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

/** A registry schema resolved for a subject (id + schema text + type). */
export interface ResolvedSchema {
  id: number;
  schema: string;
  schemaType: SchemaType;
}

/** Wraps a payload in the Confluent wire format: magic 0x00 + 4-byte BE id. */
function frameConfluent(id: number, payload: Buffer): Buffer {
  const header = Buffer.alloc(4);
  header.writeUInt32BE(id, 0);
  return Buffer.concat([Buffer.from([0x00]), header, payload]);
}

/**
 * Encodes editor JSON into a Confluent-framed buffer using a registry schema.
 * Avro records are Avro-encoded; JSON Schema payloads are sent as JSON bytes.
 * The value is validated against the schema (avsc throws on a mismatch).
 */
export function encodeRegistryField(
  text: string,
  resolved: ResolvedSchema
): Buffer | null {
  if (text.trim() === "") {
    return null;
  }
  if (resolved.schemaType === "AVRO") {
    const type = avro.Type.forSchema(JSON.parse(resolved.schema));
    return frameConfluent(resolved.id, type.toBuffer(JSON.parse(text)));
  }
  if (resolved.schemaType === "JSON") {
    const parsed = JSON.parse(text);
    return frameConfluent(resolved.id, Buffer.from(JSON.stringify(parsed), "utf8"));
  }
  if (resolved.schemaType === "PROTOBUF") {
    const root = parseProto(resolved.schema);
    const types = collectMessageTypes(root);
    if (types.length === 0) {
      throw new Error(l10n.t("Protobuf schema has no message types."));
    }
    // Encode against the first top-level message (message-index [0]).
    const type = types[0];
    const message = type.create(JSON.parse(text));
    const payload = Buffer.from(type.encode(message).finish());
    return frameConfluent(
      resolved.id,
      Buffer.concat([encodeMessageIndexes([0]), payload])
    );
  }
  throw new Error(
    l10n.t("Unsupported schema type for produce: {0}", resolved.schemaType)
  );
}

/** Generates a random, schema-conformant JSON value for auto produce. */
export function randomRegistryValue(resolved: ResolvedSchema): string {
  if (resolved.schemaType === "AVRO") {
    const type = avro.Type.forSchema(JSON.parse(resolved.schema));
    return JSON.stringify(type.random(), null, 2);
  }
  if (resolved.schemaType === "PROTOBUF") {
    return protoSkeleton(resolved.schema);
  }
  return "{}";
}

/** Builds an editable JSON skeleton for a registry schema (for the editor). */
export function schemaSkeleton(resolved: ResolvedSchema): string {
  try {
    if (resolved.schemaType === "AVRO") {
      const type = avro.Type.forSchema(JSON.parse(resolved.schema));
      return JSON.stringify(type.random(), null, 2);
    }
    if (resolved.schemaType === "PROTOBUF") {
      return protoSkeleton(resolved.schema);
    }
  } catch {
    // fall through to empty object
  }
  return "{}";
}

/** Builds a JSON skeleton object for the first message type of a .proto file. */
function protoSkeleton(schema: string): string {
  const root = parseProto(schema);
  const types = collectMessageTypes(root);
  if (types.length === 0) {
    return "{}";
  }
  const type = types[0];
  const sample: Record<string, unknown> = {};
  for (const field of type.fieldsArray) {
    sample[field.name] = field.repeated ? [] : protoFieldSample(field);
  }
  return JSON.stringify(sample, null, 2);
}

/** Returns a default sample value for a single Protobuf field. */
function protoFieldSample(field: protobuf.Field): unknown {
  switch (field.type) {
    case "string":
      return "";
    case "bool":
      return false;
    case "double":
    case "float":
    case "int32":
    case "int64":
    case "uint32":
    case "uint64":
    case "sint32":
    case "sint64":
    case "fixed32":
    case "fixed64":
    case "sfixed32":
    case "sfixed64":
      return 0;
    case "bytes":
      return "";
    default:
      return {};
  }
}

export { toMessage };

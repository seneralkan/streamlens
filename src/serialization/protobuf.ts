import * as protobuf from "protobufjs";
import type { DecodedField } from "../../shared/message";
import type { DecodeContext, Deserializer } from "./deserializers";
import { toMessage } from "./deserializers";

/**
 * Protobuf deserializer. Requires a `.proto` source (decode context `schema`)
 * and a fully-qualified message type name (`protoType`, e.g. "pkg.Message").
 * Parsed roots are cached by their source text.
 */

const rootCache = new Map<string, protobuf.Root>();

function getRoot(schema: string): protobuf.Root {
  const cached = rootCache.get(schema);
  if (cached) {
    return cached;
  }
  const root = protobuf.parse(schema, { keepCase: true }).root;
  rootCache.set(schema, root);
  return root;
}

export const protobufDeserializer: Deserializer = {
  id: "protobuf",
  decode: (buffer: Buffer, ctx: DecodeContext): DecodedField => {
    if (!ctx.schema || ctx.schema.trim() === "") {
      return {
        text: buffer.toString("hex"),
        format: "hex",
        error: "Protobuf .proto şeması gerekli.",
      };
    }
    if (!ctx.protoType || ctx.protoType.trim() === "") {
      return {
        text: buffer.toString("hex"),
        format: "hex",
        error: "Protobuf mesaj tipi gerekli (örn. paket.Mesaj).",
      };
    }
    try {
      const root = getRoot(ctx.schema);
      const type = root.lookupType(ctx.protoType.trim());
      const decoded = type.decode(buffer);
      const object = type.toObject(decoded, {
        longs: String,
        bytes: String,
        defaults: true,
        arrays: true,
        objects: true,
      });
      return { text: JSON.stringify(object, null, 2), format: "protobuf" };
    } catch (err) {
      return {
        text: buffer.toString("hex"),
        format: "hex",
        error: `Protobuf çözümlenemedi: ${toMessage(err)}`,
      };
    }
  },
};

import * as protobuf from "protobufjs";

/**
 * Helpers for the Confluent Protobuf wire format. A Confluent-framed Protobuf
 * payload looks like:
 *
 *   [0x00][4-byte BE schema id][message-index bytes][protobuf payload]
 *
 * The message-index array selects which message type inside the .proto file the
 * payload conforms to (depth-first declaration order). Confluent optimises the
 * common "first message" case ([0]) to a single 0x00 byte. Indexes and the
 * array length are written as zig-zag varints (Kafka ByteUtils.writeVarint).
 */

const protoRootCache = new Map<string, protobuf.Root>();

/** Parses .proto source into a cached protobufjs Root. */
export function parseProto(schema: string): protobuf.Root {
  let root = protoRootCache.get(schema);
  if (!root) {
    root = protobuf.parse(schema, { keepCase: true }).root;
    protoRootCache.set(schema, root);
  }
  return root;
}

/** Collects all message types in depth-first declaration order. */
export function collectMessageTypes(root: protobuf.Root): protobuf.Type[] {
  const types: protobuf.Type[] = [];
  const walk = (ns: protobuf.NamespaceBase): void => {
    for (const obj of ns.nestedArray) {
      if (obj instanceof protobuf.Type) {
        types.push(obj);
        walk(obj);
      } else if (obj instanceof protobuf.Namespace) {
        walk(obj as protobuf.NamespaceBase);
      }
    }
  };
  walk(root);
  return types;
}

/** Writes a zig-zag varint into the accumulator byte array. */
function writeVarint(out: number[], value: number): void {
  let v = (value << 1) ^ (value >> 31);
  // Treat as unsigned 32-bit for the shift loop.
  v >>>= 0;
  while (v > 0x7f) {
    out.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  out.push(v);
}

/** Reads a zig-zag varint; returns the value and the number of bytes read. */
function readVarint(buffer: Buffer, offset: number): { value: number; length: number } {
  let result = 0;
  let shift = 0;
  let length = 0;
  for (;;) {
    const byte = buffer[offset + length];
    if (byte === undefined) {
      throw new Error("Malformed Protobuf message-index varint.");
    }
    result |= (byte & 0x7f) << shift;
    length += 1;
    if ((byte & 0x80) === 0) {
      break;
    }
    shift += 7;
  }
  const zig = result >>> 0;
  const value = (zig >>> 1) ^ -(zig & 1);
  return { value, length };
}

/** Encodes a message-index array into Confluent's compact form. */
export function encodeMessageIndexes(indexes: number[]): Buffer {
  if (indexes.length === 1 && indexes[0] === 0) {
    return Buffer.from([0x00]);
  }
  const out: number[] = [];
  writeVarint(out, indexes.length);
  for (const idx of indexes) {
    writeVarint(out, idx);
  }
  return Buffer.from(out);
}

/** Reads the message-index array from a payload, returning it and its size. */
export function readMessageIndexes(buffer: Buffer): { indexes: number[]; length: number } {
  const first = readVarint(buffer, 0);
  if (first.value === 0) {
    // Optimised default: the array is [0].
    return { indexes: [0], length: first.length };
  }
  const count = first.value;
  let offset = first.length;
  const indexes: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const next = readVarint(buffer, offset);
    indexes.push(next.value);
    offset += next.length;
  }
  return { indexes, length: offset };
}

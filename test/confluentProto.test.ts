import { describe, expect, it } from "vitest";
import {
  collectMessageTypes,
  encodeMessageIndexes,
  parseProto,
  readMessageIndexes,
} from "../src/serialization/confluentProto";

/**
 * Pure unit coverage for the Confluent Protobuf message-index framing — the
 * core of Protobuf Schema Registry support. No broker required.
 */
describe("confluentProto message-index framing", () => {
  it("optimizes the [0] index to a single zero byte", () => {
    const buf = encodeMessageIndexes([0]);
    expect(buf).toEqual(Buffer.from([0x00]));
    const { indexes, length } = readMessageIndexes(buf);
    expect(indexes).toEqual([0]);
    expect(length).toBe(1);
  });

  it("round-trips a multi-element message index via zig-zag varint", () => {
    const buf = encodeMessageIndexes([1, 0]);
    const { indexes } = readMessageIndexes(buf);
    expect(indexes).toEqual([1, 0]);
  });

  it("collects nested message types depth-first", () => {
    const root = parseProto(`syntax = "proto3";
message Outer {
  message Inner {
    string a = 1;
  }
  string b = 1;
}
message Second {
  int32 c = 1;
}`);
    const names = collectMessageTypes(root).map((t) => t.name);
    expect(names).toContain("Outer");
    expect(names).toContain("Inner");
    expect(names).toContain("Second");
  });
});

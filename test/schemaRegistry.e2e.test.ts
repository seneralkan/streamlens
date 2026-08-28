import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SchemaRegistryClient } from "../src/kafka/schemaRegistryClient";
import {
  encodeRegistryField,
  type ResolvedSchema,
} from "../src/serialization/serializers";
import { decodeMessageAsync } from "../src/serialization";
import type { KafkaMessage } from "kafkajs";
import { SR_URL, uniqueName } from "./helpers/kafka";

const AVRO_SCHEMA = JSON.stringify({
  type: "record",
  name: "Customer",
  fields: [
    { name: "id", type: "int" },
    { name: "name", type: "string" },
  ],
});

const AVRO_SCHEMA_COMPATIBLE = JSON.stringify({
  type: "record",
  name: "Customer",
  fields: [
    { name: "id", type: "int" },
    { name: "name", type: "string" },
    { name: "email", type: "string", default: "" },
  ],
});

const AVRO_SCHEMA_BREAKING = JSON.stringify({
  type: "record",
  name: "Customer",
  fields: [
    { name: "id", type: "int" },
    { name: "name", type: "string" },
    { name: "age", type: "int" }, // required, no default → not backward compatible
  ],
});

const JSON_SCHEMA = JSON.stringify({
  type: "object",
  properties: { sku: { type: "string" }, price: { type: "number" } },
  required: ["sku"],
});

const PROTO_SCHEMA = `syntax = "proto3";
message Shipment {
  string id = 1;
  int32 quantity = 2;
}`;

/**
 * Integration coverage for the Schema Registry HTTP client plus the Confluent
 * wire-format round-trip: register a schema, fetch it back, check compatibility,
 * then encode an editor value and decode it via the same schema id.
 */
describe("schemaRegistry + serialization (e2e)", () => {
  let client: SchemaRegistryClient;
  const avroSubject = uniqueName("e2e-customer") + "-value";
  const jsonSubject = uniqueName("e2e-product") + "-value";
  const protoSubject = uniqueName("e2e-shipment") + "-value";

  beforeAll(() => {
    client = new SchemaRegistryClient(SR_URL);
  });

  afterAll(async () => {
    for (const s of [avroSubject, jsonSubject, protoSubject]) {
      await client.deleteSubject(s, true).catch(() => undefined);
    }
  });

  it("registers AVRO, JSON and PROTOBUF schemas and lists them", async () => {
    const avroId = await client.registerSchema(avroSubject, AVRO_SCHEMA, "AVRO");
    const jsonId = await client.registerSchema(jsonSubject, JSON_SCHEMA, "JSON");
    const protoId = await client.registerSchema(
      protoSubject,
      PROTO_SCHEMA,
      "PROTOBUF"
    );
    expect(avroId).toBeGreaterThan(0);
    expect(jsonId).toBeGreaterThan(0);
    expect(protoId).toBeGreaterThan(0);

    const subjects = await client.listSubjects();
    expect(subjects).toEqual(
      expect.arrayContaining([avroSubject, jsonSubject, protoSubject])
    );
  });

  it("fetches a registered schema by id", async () => {
    const latest = await client.tryLatest(avroSubject);
    expect(latest).toBeDefined();
    const byId = await client.getById(latest!.id);
    expect(byId?.schemaType).toBe("AVRO");
    expect(byId?.schema).toContain("Customer");
  });

  it("returns subject detail with the current version", async () => {
    const detail = await client.subjectDetail(jsonSubject);
    expect(detail.subject).toBe(jsonSubject);
    expect(detail.current.schemaType).toBe("JSON");
  });

  it("reports a backward-compatible schema change as compatible", async () => {
    const result = await client.checkCompatibility(
      avroSubject,
      AVRO_SCHEMA_COMPATIBLE,
      "AVRO"
    );
    expect(result.compatible).toBe(true);
  });

  it("reports a breaking schema change as incompatible", async () => {
    await client.setCompatibility(avroSubject, "BACKWARD");
    const result = await client.checkCompatibility(
      avroSubject,
      AVRO_SCHEMA_BREAKING,
      "AVRO"
    );
    expect(result.compatible).toBe(false);
  });

  it("round-trips an AVRO value through the Confluent wire format", async () => {
    const latest = await client.tryLatest(avroSubject);
    const resolved: ResolvedSchema = {
      id: latest!.id,
      schema: latest!.schema,
      schemaType: "AVRO",
    };
    const encoded = encodeRegistryField(
      JSON.stringify({ id: 7, name: "Ada" }),
      resolved
    );
    expect(encoded).not.toBeNull();
    expect(encoded![0]).toBe(0x00); // magic byte

    const decoded = await decodeRoundTrip(encoded!, client);
    expect(decoded).toMatchObject({ id: 7, name: "Ada" });
  });

  it("round-trips a PROTOBUF value through the message-index framing", async () => {
    const latest = await client.tryLatest(protoSubject);
    const resolved: ResolvedSchema = {
      id: latest!.id,
      schema: latest!.schema,
      schemaType: "PROTOBUF",
    };
    const encoded = encodeRegistryField(
      JSON.stringify({ id: "S-1", quantity: 3 }),
      resolved
    );
    expect(encoded![0]).toBe(0x00);

    const decoded = await decodeRoundTrip(encoded!, client);
    expect(decoded).toMatchObject({ id: "S-1", quantity: 3 });
  });

  it("permanently deletes a subject", async () => {
    const throwaway = uniqueName("e2e-del") + "-value";
    await client.registerSchema(throwaway, AVRO_SCHEMA, "AVRO");
    expect(await client.listSubjects()).toContain(throwaway);
    await client.deleteSubject(throwaway, true);
    expect(await client.listSubjects()).not.toContain(throwaway);
  });
});

/**
 * Decodes a Confluent-framed value buffer via decodeMessageAsync using the
 * registry client as the schema resolver, and returns the parsed value object.
 */
async function decodeRoundTrip(
  value: Buffer,
  client: SchemaRegistryClient
): Promise<unknown> {
  const message = {
    key: null,
    value,
    timestamp: "0",
    offset: "0",
    attributes: 0,
    headers: {},
  } as unknown as KafkaMessage;

  const decoded = await decodeMessageAsync(
    0,
    message,
    {
      keyDeserializer: "string",
      valueDeserializer: "schema-registry",
      keyCtx: {},
      valueCtx: {},
    },
    async (id) => {
      const info = await client.getById(id);
      return info
        ? { schema: info.schema, schemaType: info.schemaType }
        : undefined;
    }
  );
  return JSON.parse(decoded.value.text ?? "null");
}

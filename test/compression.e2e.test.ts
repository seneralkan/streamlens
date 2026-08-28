import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pkg from "kafkajs";
import { registerCompressionCodecs } from "../src/kafka/compressionCodecs";
import { createTopic, deleteTopic } from "../src/kafka/topicService";
import { connectAdmin, testKafka, uniqueName } from "./helpers/kafka";
import type { Admin } from "kafkajs";

const { CompressionTypes } = pkg;

/**
 * Integration coverage for the pure-JS Snappy codec and idempotent (acks=all)
 * produce path, round-tripped through a real broker. Each case uses its own
 * topic so a fresh consumer reads exactly the message it produced.
 */
describe("compression codecs (e2e)", () => {
  let admin: Admin;

  beforeAll(async () => {
    registerCompressionCodecs();
    admin = await connectAdmin("e2e-compression-admin");
  }, 60000);

  afterAll(async () => {
    await admin.disconnect();
  });

  async function roundTrip(
    compression: number,
    idempotent: boolean
  ): Promise<string> {
    const topic = uniqueName("e2e-compression");
    await createTopic(admin, {
      clusterId: "test-cluster",
      name: topic,
      numPartitions: 1,
      replicationFactor: 1,
      configs: [],
    });
    const kafka = testKafka("e2e-compression-client");
    const producer = kafka.producer({ idempotent });
    await producer.connect();
    const value = JSON.stringify({ compression, idempotent, n: 7 });
    await producer.send({
      topic,
      compression,
      acks: -1,
      messages: [{ key: "k", value }],
    });
    await producer.disconnect();

    const consumer = kafka.consumer({ groupId: uniqueName("e2e-comp-grp") });
    await consumer.connect();
    await consumer.subscribe({ topic, fromBeginning: true });
    let received = "";
    await new Promise<void>((resolve) => {
      const done = setTimeout(resolve, 6000);
      void consumer.run({
        eachMessage: async ({ message }) => {
          received = message.value?.toString() ?? "";
          clearTimeout(done);
          resolve();
        },
      });
    });
    await consumer.disconnect();
    await deleteTopic(admin, topic).catch(() => undefined);
    return received;
  }

  it("round-trips a gzip-compressed message", async () => {
    const value = await roundTrip(CompressionTypes.GZIP, false);
    expect(JSON.parse(value).compression).toBe(CompressionTypes.GZIP);
  });

  it("round-trips a Snappy-compressed message (pure-JS codec)", async () => {
    const value = await roundTrip(CompressionTypes.Snappy, false);
    expect(JSON.parse(value).compression).toBe(CompressionTypes.Snappy);
  });

  it("produces with an idempotent producer (acks=all)", async () => {
    const value = await roundTrip(CompressionTypes.Snappy, true);
    expect(JSON.parse(value).idempotent).toBe(true);
  });
});

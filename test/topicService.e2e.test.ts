import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Admin } from "kafkajs";
import {
  createTopic,
  deleteTopic,
  getTopicDetail,
  listTopics,
  updateTopicConfigs,
} from "../src/kafka/topicService";
import { connectAdmin, uniqueName } from "./helpers/kafka";

/**
 * Integration coverage for the topic service against a real broker: create →
 * list → detail → config update → delete.
 */
describe("topicService (e2e)", () => {
  let admin: Admin;
  const topic = uniqueName("e2e-topic");

  beforeAll(async () => {
    admin = await connectAdmin("e2e-topic-admin");
  });

  afterAll(async () => {
    await deleteTopic(admin, topic).catch(() => undefined);
    await admin.disconnect();
  });

  it("creates a topic with partitions and config", async () => {
    const created = await createTopic(admin, {
      clusterId: "test-cluster",
      name: topic,
      numPartitions: 3,
      replicationFactor: 1,
      configs: [{ name: "retention.ms", value: "600000" }],
    });
    expect(created).toBe(true);
  });

  it("lists the created topic", async () => {
    const topics = await listTopics(admin, false);
    const names = topics.map((t) => t.name);
    expect(names).toContain(topic);
    const entry = topics.find((t) => t.name === topic);
    expect(entry?.partitionCount).toBe(3);
  });

  it("returns partition detail and configs", async () => {
    const detail = await getTopicDetail(admin, "test-cluster", topic);
    expect(detail.name).toBe(topic);
    expect(detail.partitions).toHaveLength(3);
    const retention = detail.configs.find((c) => c.name === "retention.ms");
    expect(retention?.value).toBe("600000");
  });

  it("updates a topic config override", async () => {
    await updateTopicConfigs(admin, topic, [
      { name: "retention.ms", value: "1200000" },
    ]);
    const detail = await getTopicDetail(admin, "test-cluster", topic);
    const retention = detail.configs.find((c) => c.name === "retention.ms");
    expect(retention?.value).toBe("1200000");
  });

  it("deletes the topic", async () => {
    await deleteTopic(admin, topic);
    const topics = await listTopics(admin, false);
    expect(topics.map((t) => t.name)).not.toContain(topic);
  });
});

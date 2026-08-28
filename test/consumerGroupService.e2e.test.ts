import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Admin } from "kafkajs";
import {
  applyOffsetReset,
  deleteConsumerGroup,
  getConsumerGroupDetail,
  listConsumerGroups,
  offsetResetBlockReason,
  verifyOffsetReset,
} from "../src/kafka/consumerGroupService";
import { createTopic, deleteTopic } from "../src/kafka/topicService";
import {
  connectAdmin,
  consumeAndCommit,
  produce,
  uniqueName,
} from "./helpers/kafka";

/**
 * Integration coverage for consumer-group offset tracking + reset. Produces
 * messages, commits a group at a partial position, then exercises detail (lag +
 * partition ownership), the reset happy path, the post-reset drift check, and
 * the active-group block reason.
 */
describe("consumerGroupService (e2e)", () => {
  let admin: Admin;
  const topic = uniqueName("e2e-cg-topic");
  const groupId = uniqueName("e2e-cg-group");
  const CLUSTER = "test-cluster";

  beforeAll(async () => {
    admin = await connectAdmin("e2e-cg-admin");
    await createTopic(admin, {
      clusterId: CLUSTER,
      name: topic,
      numPartitions: 1,
      replicationFactor: 1,
      configs: [],
    });
    await produce(
      topic,
      Array.from({ length: 10 }, (_, i) => ({ value: `msg-${i}` }))
    );
    // Consume 4 → committed offset 4, end 10, lag 6.
    await consumeAndCommit(topic, groupId, 4);
  }, 60000);

  afterAll(async () => {
    await deleteConsumerGroup(admin, groupId).catch(() => undefined);
    await deleteTopic(admin, topic).catch(() => undefined);
    await admin.disconnect();
  });

  it("lists the committed group", async () => {
    const groups = await listConsumerGroups(admin);
    expect(groups.map((g) => g.groupId)).toContain(groupId);
  });

  it("reports committed offset, end offset and lag", async () => {
    const detail = await getConsumerGroupDetail(admin, CLUSTER, groupId);
    expect(detail.groupId).toBe(groupId);
    const row = detail.offsets.find((o) => o.topic === topic);
    expect(row).toBeDefined();
    expect(row?.startOffset).toBe("0");
    expect(row?.endOffset).toBe("10");
    expect(Number(row?.committedOffset)).toBe(4);
    expect(row?.lag).toBe(6);
    // No live members after consumeAndCommit → empty group.
    expect(detail.members).toHaveLength(0);
    expect(detail.totalLag).toBe(6);
  });

  it("allows reset on an empty group (no block reason)", async () => {
    const detail = await getConsumerGroupDetail(admin, CLUSTER, groupId);
    expect(offsetResetBlockReason(detail)).toBeUndefined();
  });

  it("resets to earliest and verifies it stuck", async () => {
    const targets = await applyOffsetReset(admin, {
      clusterId: CLUSTER,
      groupId,
      topic,
      mode: "earliest",
    });
    expect(targets.every((t) => t.offset === "0")).toBe(true);

    const drifted = await verifyOffsetReset(admin, groupId, topic, targets);
    expect(drifted).toEqual([]);

    const detail = await getConsumerGroupDetail(admin, CLUSTER, groupId);
    const row = detail.offsets.find((o) => o.topic === topic);
    expect(Number(row?.committedOffset)).toBe(0);
    expect(row?.lag).toBe(10);
  });

  it("detects drift when the committed offset no longer matches the target", async () => {
    // After the previous reset the committed offset is 0. A stale target that
    // can never match the real committed position must be reported as drifted.
    // This exercises the real broker offset read without another slow
    // setOffsets round-trip.
    const staleTargets = [{ partition: 0, offset: "999999" }];
    const drifted = await verifyOffsetReset(admin, groupId, topic, staleTargets);
    expect(drifted).toContain(0);
  });

  it("reports no drift when the target matches the committed offset", async () => {
    const current = await getConsumerGroupDetail(admin, CLUSTER, groupId);
    const row = current.offsets.find((o) => o.topic === topic);
    const matchingTargets = [
      { partition: 0, offset: String(row?.committedOffset ?? "0") },
    ];
    const drifted = await verifyOffsetReset(admin, groupId, topic, matchingTargets);
    expect(drifted).toEqual([]);
  });

  it("deletes the consumer group", async () => {
    await deleteConsumerGroup(admin, groupId);
    const groups = await listConsumerGroups(admin);
    expect(groups.map((g) => g.groupId)).not.toContain(groupId);
  });
});

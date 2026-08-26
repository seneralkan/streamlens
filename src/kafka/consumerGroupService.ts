import type { Admin } from "kafkajs";
import { AssignerProtocol } from "kafkajs";
import { l10n } from "vscode";
import type {
  ConsumerGroupDetail,
  ConsumerGroupState,
  ConsumerGroupSummary,
  GroupMemberInfo,
  GroupPartitionOffset,
  OffsetResetPreview,
  OffsetResetPreviewRow,
  OffsetResetRequest,
} from "../../shared/consumerGroup";

/**
 * Stateless helpers around the KafkaJS admin client for consumer group
 * operations. Callers own the connection lifecycle (ClusterManager).
 */

/** Lists consumer groups, sorted by id. Enriches with state/member count. */
export async function listConsumerGroups(
  admin: Admin
): Promise<ConsumerGroupSummary[]> {
  const { groups } = await admin.listGroups();
  const ids = groups.map((g) => g.groupId);
  const stateById = new Map<
    string,
    { state: ConsumerGroupState; memberCount: number }
  >();

  if (ids.length > 0) {
    try {
      const described = await admin.describeGroups(ids);
      for (const g of described.groups) {
        stateById.set(g.groupId, {
          state: g.state,
          memberCount: g.members.length,
        });
      }
    } catch {
      // describeGroups can fail for some coordinator states — degrade to
      // the plain list without state enrichment.
    }
  }

  return groups
    .map((g) => ({
      groupId: g.groupId,
      protocolType: g.protocolType,
      state: stateById.get(g.groupId)?.state,
      memberCount: stateById.get(g.groupId)?.memberCount,
    }))
    .sort((a, b) => a.groupId.localeCompare(b.groupId));
}

/** Decodes a member's assignment buffer into topic → partitions entries. */
function decodeAssignments(
  buffer: Buffer
): { topic: string; partitions: number[] }[] {
  if (!buffer || buffer.length === 0) {
    return [];
  }
  try {
    const decoded = AssignerProtocol.MemberAssignment.decode(buffer);
    const assignment = decoded?.assignment ?? {};
    return Object.entries(assignment)
      .map(([topic, partitions]) => ({
        topic,
        partitions: [...(partitions as number[])].sort((a, b) => a - b),
      }))
      .sort((a, b) => a.topic.localeCompare(b.topic));
  } catch {
    return [];
  }
}

/**
 * Fetches full detail for a group: state, members with assignments, and
 * per-partition committed/end offsets with lag.
 */
export async function getConsumerGroupDetail(
  admin: Admin,
  clusterId: string,
  groupId: string
): Promise<ConsumerGroupDetail> {
  const described = await admin.describeGroups([groupId]);
  const group = described.groups.find((g) => g.groupId === groupId);
  const state: ConsumerGroupState = group?.state ?? "Unknown";

  const members: GroupMemberInfo[] = (group?.members ?? [])
    .map((m) => ({
      memberId: m.memberId,
      clientId: m.clientId,
      clientHost: m.clientHost,
      assignments: decodeAssignments(m.memberAssignment),
    }))
    .sort((a, b) => a.memberId.localeCompare(b.memberId));

  // Map partition ownership by (topic, partition) → member.
  const ownerByKey = new Map<string, { memberId: string; clientId: string }>();
  for (const m of members) {
    for (const a of m.assignments) {
      for (const p of a.partitions) {
        ownerByKey.set(`${a.topic}/${p}`, {
          memberId: m.memberId,
          clientId: m.clientId,
        });
      }
    }
  }

  const committed = await admin.fetchOffsets({ groupId });
  const topics = committed.map((t) => t.topic);

  // Fetch start (low) and end (high) offsets per topic in parallel.
  const boundsByTopic = new Map<
    string,
    Map<number, { low: string; high: string }>
  >();
  await Promise.all(
    topics.map(async (topic) => {
      const offsets = await admin.fetchTopicOffsets(topic);
      boundsByTopic.set(
        topic,
        new Map(offsets.map((o) => [o.partition, { low: o.low, high: o.high }]))
      );
    })
  );

  const offsets: GroupPartitionOffset[] = [];
  for (const t of committed) {
    for (const p of t.partitions) {
      const bounds = boundsByTopic.get(t.topic)?.get(p.partition);
      const endOffset = bounds?.high ?? "0";
      const startOffset = bounds?.low ?? "0";
      const committedOffset = p.offset === "-1" ? null : p.offset;
      const lag =
        committedOffset === null
          ? null
          : Math.max(0, Number(endOffset) - Number(committedOffset));
      const owner = ownerByKey.get(`${t.topic}/${p.partition}`);
      offsets.push({
        topic: t.topic,
        partition: p.partition,
        committedOffset,
        startOffset,
        endOffset,
        lag,
        memberId: owner?.memberId,
        clientId: owner?.clientId,
      });
    }
  }

  offsets.sort(
    (a, b) =>
      a.topic.localeCompare(b.topic) || a.partition - b.partition
  );

  const totalLag = offsets.reduce((sum, o) => sum + (o.lag ?? 0), 0);
  const hasActiveMembers = members.length > 0;

  return {
    clusterId,
    groupId,
    state,
    protocol: group?.protocol ?? "",
    protocolType: group?.protocolType ?? "",
    members,
    offsets,
    totalLag,
    hasActiveMembers,
  };
}

/**
 * Builds a human-readable reason explaining why a group cannot be reset, or
 * undefined when the reset is allowed. A group is resettable only when it has
 * no registered members (state Empty/Dead) — otherwise the broker rejects the
 * offset commit. The message names the state and the members holding the group
 * so the user can identify and stop them.
 */
export function offsetResetBlockReason(
  detail: ConsumerGroupDetail
): string | undefined {
  const resettable =
    detail.members.length === 0 &&
    (detail.state === "Empty" || detail.state === "Dead");
  if (resettable) {
    return undefined;
  }
  if (detail.members.length === 0) {
    // No members but a transitional state (e.g. rebalancing).
    return l10n.t(
      'Group is in "{0}" state. Offset reset is only allowed for groups in the "Empty" state; try again in a few seconds.',
      detail.state ?? ""
    );
  }
  const who = detail.members
    .slice(0, 5)
    .map((m) => `${m.clientId || m.memberId}@${m.clientHost}`)
    .join(", ");
  const more = detail.members.length > 5 ? " …" : "";
  return l10n.t(
    "Group is active (state: {0}, {1} member(s): {2}{3}). Offset reset needs an empty group — stop these consumers first. If you already stopped them, wait a few seconds for the broker session to expire (a crashed consumer lingers until its session timeout), then refresh and retry.",
    detail.state ?? "",
    detail.members.length,
    who,
    more
  );
}

/**
 * Computes the target offsets for a reset without applying them. Returns a
 * preview, or a blocked preview when the group is active.
 */
export async function previewOffsetReset(
  admin: Admin,
  req: OffsetResetRequest,
  detail: ConsumerGroupDetail
): Promise<OffsetResetPreview> {
  const base = { groupId: req.groupId, topic: req.topic, mode: req.mode };

  const blockedReason = offsetResetBlockReason(detail);
  if (blockedReason) {
    return { ...base, rows: [], blockedReason };
  }

  const current = await admin.fetchOffsets({
    groupId: req.groupId,
    topics: [req.topic],
  });
  const currentByPartition = new Map<number, string>();
  for (const t of current) {
    for (const p of t.partitions) {
      currentByPartition.set(p.partition, p.offset);
    }
  }

  const targets = await computeTargetOffsets(admin, req);
  const rows: OffsetResetPreviewRow[] = targets
    .map((t) => {
      const cur = currentByPartition.get(t.partition);
      return {
        partition: t.partition,
        currentOffset: cur == null || cur === "-1" ? null : cur,
        targetOffset: t.offset,
      };
    })
    .sort((a, b) => a.partition - b.partition);

  return { ...base, rows };
}

/**
 * Applies an offset reset. Recomputes the target offsets and commits them via
 * setOffsets so all four modes share one code path. Returns the committed
 * targets so callers can verify they persisted.
 */
export async function applyOffsetReset(
  admin: Admin,
  req: OffsetResetRequest
): Promise<{ partition: number; offset: string }[]> {
  const targets = await computeTargetOffsets(admin, req);
  await admin.setOffsets({
    groupId: req.groupId,
    topic: req.topic,
    partitions: targets.map((t) => ({
      partition: t.partition,
      offset: t.offset,
    })),
  });
  return targets;
}

/**
 * Reads back the group's committed offsets for a topic and returns the
 * partitions whose committed value does not match the requested target. A
 * non-empty result means the reset did not stick — typically because a live
 * consumer re-committed its own position right after the reset.
 */
export async function verifyOffsetReset(
  admin: Admin,
  groupId: string,
  topic: string,
  targets: { partition: number; offset: string }[]
): Promise<number[]> {
  const current = await admin.fetchOffsets({ groupId, topics: [topic] });
  const byPartition = new Map<number, string>();
  for (const t of current) {
    for (const p of t.partitions) {
      byPartition.set(p.partition, p.offset);
    }
  }
  return targets
    .filter((t) => byPartition.get(t.partition) !== t.offset)
    .map((t) => t.partition)
    .sort((a, b) => a - b);
}

/** Resolves per-partition target offsets for a reset request. */
async function computeTargetOffsets(
  admin: Admin,
  req: OffsetResetRequest
): Promise<{ partition: number; offset: string }[]> {
  if (req.mode === "timestamp") {
    if (req.timestamp == null) {
      throw new Error(l10n.t("Timestamp is required."));
    }
    const byTs = await admin.fetchTopicOffsetsByTimestamp(
      req.topic,
      req.timestamp
    );
    return byTs.map((o) => ({ partition: o.partition, offset: o.offset }));
  }

  const offsets = await admin.fetchTopicOffsets(req.topic);

  if (req.mode === "specific") {
    if (req.offset == null || req.offset.trim() === "") {
      throw new Error(l10n.t("Target offset is required."));
    }
    const target = req.offset.trim();
    // Clamp the requested offset into each partition's [low, high] range.
    return offsets.map((o) => {
      const low = Number(o.low);
      const high = Number(o.high);
      const desired = Number(target);
      const clamped = Math.max(low, Math.min(high, desired));
      return { partition: o.partition, offset: String(clamped) };
    });
  }

  // earliest → low water mark, latest → high water mark.
  return offsets.map((o) => ({
    partition: o.partition,
    offset: req.mode === "earliest" ? o.low : o.high,
  }));
}

/** Deletes a consumer group. */
export async function deleteConsumerGroup(
  admin: Admin,
  groupId: string
): Promise<void> {
  await admin.deleteGroups([groupId]);
}

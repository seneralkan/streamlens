/**
 * Shared consumer group types used by both the extension host and the webview.
 *
 * These describe the group list in the tree, and the member/lag data plus
 * offset-reset controls shown in the consumer group detail panel.
 */

/** Consumer group state as reported by Kafka. */
export type ConsumerGroupState =
  | "Unknown"
  | "PreparingRebalance"
  | "CompletingRebalance"
  | "Stable"
  | "Dead"
  | "Empty";

/** A lightweight consumer group entry for the tree list. */
export interface ConsumerGroupSummary {
  groupId: string;
  protocolType: string;
  /** Present once the group has been described. */
  state?: ConsumerGroupState;
  memberCount?: number;
}

/** A single partition assigned to / tracked by a group, with lag. */
export interface GroupPartitionOffset {
  topic: string;
  partition: number;
  /** Committed offset, or null when the group has never committed. */
  committedOffset: string | null;
  /** Log-start offset (low water mark). */
  startOffset: string;
  /** Log-end offset (high water mark). */
  endOffset: string;
  /** endOffset - committedOffset, or null when there is no commit. */
  lag: number | null;
  /** Member id currently owning this partition, if any. */
  memberId?: string;
  /** Client id of the owning member, if any (for visualization/labels). */
  clientId?: string;
}

/** A member of a consumer group with its partition assignments. */
export interface GroupMemberInfo {
  memberId: string;
  clientId: string;
  clientHost: string;
  assignments: { topic: string; partitions: number[] }[];
}

/** Full consumer group detail shown in the panel. */
export interface ConsumerGroupDetail {
  clusterId: string;
  groupId: string;
  state: ConsumerGroupState;
  protocol: string;
  protocolType: string;
  members: GroupMemberInfo[];
  offsets: GroupPartitionOffset[];
  /** Sum of positive lag across all partitions. */
  totalLag: number;
  /** True when the group currently has active members (reset is unsafe). */
  hasActiveMembers: boolean;
}

/** How a reset should determine target offsets. */
export type OffsetResetMode = "earliest" | "latest" | "timestamp" | "specific";

/** Request to preview or apply an offset reset. */
export interface OffsetResetRequest {
  clusterId: string;
  groupId: string;
  topic: string;
  mode: OffsetResetMode;
  /** Epoch millis, required when mode is "timestamp". */
  timestamp?: number;
  /** Target offset, required when mode is "specific" (applied to all partitions). */
  offset?: string;
}

/** A single partition's proposed offset change for a reset preview. */
export interface OffsetResetPreviewRow {
  partition: number;
  currentOffset: string | null;
  targetOffset: string;
}

/** Preview of an offset reset before it is applied. */
export interface OffsetResetPreview {
  groupId: string;
  topic: string;
  mode: OffsetResetMode;
  rows: OffsetResetPreviewRow[];
  /** Blocking reason (e.g. active members); when set the reset is refused. */
  blockedReason?: string;
}

/** Result of a consumer group action (reset/delete). */
export interface GroupActionResult {
  ok: boolean;
  message: string;
  groupId?: string;
}

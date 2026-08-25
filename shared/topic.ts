/**
 * Shared topic types used by both the extension host and the webview.
 *
 * These describe the topic list rendered in the tree, and the partition and
 * configuration data shown in the topic detail panel.
 */

/** A lightweight topic entry for the tree list. */
export interface TopicSummary {
  name: string;
  partitionCount: number;
  replicationFactor: number;
  isInternal: boolean;
}

/** Per-partition placement and offset data. */
export interface PartitionDetail {
  partition: number;
  leader: number;
  replicas: number[];
  isr: number[];
  offlineReplicas: number[];
  /** Low water mark (earliest available offset). */
  low: string;
  /** High water mark (next offset to be produced). */
  high: string;
  /** high - low, i.e. the number of retained messages. */
  messageCount: number;
}

/** Where a config value originates, normalised from the Kafka config source. */
export type TopicConfigSource =
  | "topic"
  | "dynamic-broker"
  | "static-broker"
  | "default"
  | "unknown";

/** A single topic-level configuration entry. */
export interface TopicConfigEntry {
  name: string;
  value: string;
  source: TopicConfigSource;
  isDefault: boolean;
  isReadOnly: boolean;
  isSensitive: boolean;
}

/** Full topic detail shown in the topic panel. */
export interface TopicDetail {
  clusterId: string;
  name: string;
  isInternal: boolean;
  partitions: PartitionDetail[];
  configs: TopicConfigEntry[];
  /** Sum of message counts across all partitions. */
  totalMessages: number;
}

/** Payload for creating a new topic. */
export interface CreateTopicRequest {
  clusterId: string;
  name: string;
  numPartitions: number;
  replicationFactor: number;
  configs: { name: string; value: string }[];
}

/** A single config override to apply to a topic. */
export interface TopicConfigChange {
  name: string;
  value: string;
}

/** Result of a create/delete/alter topic operation. */
export interface TopicActionResult {
  ok: boolean;
  message: string;
  /** Present on success when the action targets a specific topic. */
  topic?: string;
}

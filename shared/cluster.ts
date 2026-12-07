/**
 * Shared cluster runtime types used by both the extension host and the webview.
 *
 * These describe live connection status and the data rendered in the cluster
 * overview panel and the add/edit form.
 */

import type {
  AgentAccess,
  ClusterEnvironment,
  SaslMechanism,
  SecurityProtocol,
} from "./connection";
import type { TopicConfigEntry } from "./topic";

/** Live connection state for a cluster. */
export type ConnectionStatus =
  | "connected"
  | "connecting"
  | "disconnected"
  | "error";

/** A single broker as reported by the cluster metadata. */
export interface BrokerInfo {
  nodeId: number;
  host: string;
  port: number;
  isController: boolean;
}

/**
 * A broker's configuration as shown in the broker detail panel. Config entries
 * share the topic config shape (name, value, source, read-only, sensitive).
 */
export interface BrokerDetail {
  clusterId: string;
  nodeId: number;
  /** Undefined when the broker is no longer in the cluster metadata. */
  host?: string;
  port?: number;
  isController: boolean;
  configs: TopicConfigEntry[];
  /** Present when the configs could not be loaded. */
  error?: string;
}

/** Aggregated cluster overview data shown in the overview panel. */
export interface ClusterOverview {
  id: string;
  name: string;
  status: ConnectionStatus;
  securityProtocol: SecurityProtocol;
  brokers: BrokerInfo[];
  clusterId?: string;
  controllerId?: number | null;
  /** ISO timestamp of when the connection was established. */
  connectedSince?: string;
  /** KRaft / ZooKeeper, when it could be detected. */
  mode?: ClusterMode;
  /** Present when status is "error". */
  error?: string;
}

/** How the cluster stores its metadata. */
export type ClusterMode = "kraft" | "zookeeper" | "unknown";

/**
 * Why a mode was chosen: DescribeQuorum answered, a finalized
 * `metadata.version` feature exists (both KRaft), or the broker advertises
 * ZooKeeper-only inter-broker APIs.
 */
export type ModeEvidence = "describeQuorum" | "metadataVersion" | "zkApis";

/** broker = observer, controller = dedicated voter, combined = voter that is also a broker. */
export type NodeRole = "broker" | "controller" | "combined";

/** One voter or observer of the KRaft metadata quorum. */
export interface QuorumNode {
  nodeId: number;
  voter: boolean;
  role: NodeRole;
  logEndOffset: number;
  /** High watermark − log end offset. */
  lag: number;
  /** Broker clock, ms since epoch. Absent before Kafka 3.3 (DescribeQuorum v1). */
  lastFetchTimestamp?: number;
  lastCaughtUpTimestamp?: number;
  /** Controller "host:port" endpoints. Kafka 3.9+ (DescribeQuorum v2) only. */
  endpoints?: string[];
}

export interface QuorumInfo {
  leaderId: number;
  leaderEpoch: number;
  highWatermark: number;
  nodes: QuorumNode[];
}

/** A finalized feature version (e.g. metadata.version) from ApiVersions v3+. */
export interface FinalizedFeature {
  name: string;
  minVersion: number;
  maxVersion: number;
}

/** Control-plane view of a cluster, shown in the metadata panel. */
export interface ClusterMetadata {
  clusterId: string;
  mode: ClusterMode;
  evidence: ModeEvidence[];
  /** Active controller: the quorum leader on KRaft, the Metadata controller on ZooKeeper. */
  controllerId?: number;
  quorum?: QuorumInfo;
  features: FinalizedFeature[];
  /** "unsupported" on ZooKeeper clusters; "unauthorized" without DESCRIBE on CLUSTER. */
  quorumStatus: "ok" | "unauthorized" | "unsupported" | "error";
  error?: string;
  /** ISO timestamp. */
  fetchedAt: string;
}

/**
 * Flat form representation used by the add/edit cluster webview. Secrets travel
 * with the form only while saving; they are persisted to SecretStorage and
 * never echoed back to the webview.
 */
export interface ClusterFormData {
  /** Present when editing an existing cluster. */
  id?: string;
  name: string;
  /** Comma-separated broker list as typed in the form. */
  brokers: string;
  securityProtocol: SecurityProtocol;
  saslMechanism?: SaslMechanism;
  saslUsername?: string;
  saslPassword?: string;
  sslRejectUnauthorized?: boolean;
  sslCa?: string;
  sslCert?: string;
  sslKey?: string;
  schemaRegistryUrl?: string;
  environment?: ClusterEnvironment;
  agentAccess?: AgentAccess;
}

/** Result of a connection test or connect attempt. */
export interface ConnectionResult {
  ok: boolean;
  message: string;
}

import type { Kafka } from "kafkajs";
import type {
  ClusterMetadata,
  ClusterMode,
  FinalizedFeature,
  ModeEvidence,
  QuorumNode,
} from "../../shared/cluster";

/*
 * KafkaJS 2.2.4 has no admin API for DescribeQuorum or finalized features, so
 * these requests go out raw over KafkaJS's own (private) Cluster/Broker
 * objects, which reuses its SSL/SASL handling. KafkaJS is frozen at 2.2.4;
 * the metadata e2e test fails loudly if these internals ever move.
 * No `vscode` import here: Phase 10's headless core reuses this module.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
const Encoder = require("kafkajs/src/protocol/encoder");
const Decoder = require("kafkajs/src/protocol/decoder");
const { createErrorFromCode } = require("kafkajs/src/protocol/error");
/* eslint-enable @typescript-eslint/no-require-imports */

interface Dec {
  offset: number;
  buffer: Buffer;
  readInt16(): number;
  readInt32(): number;
  readInt64(): bigint | number | string;
  readUVarInt(): number;
  readUVarIntString(): string | null;
  readUVarIntArray<T>(reader: (d: Dec) => T): T[] | null;
}

interface RawBroker {
  versions: Record<number, { minVersion: number; maxVersion: number }>;
  metadata(topics: string[]): Promise<{ controllerId: number | null; brokers: { nodeId: number }[] }>;
  connectionPool: { send(r: unknown): Promise<unknown> };
}

const API_VERSIONS = 18;
const DESCRIBE_QUORUM = 55;
/** LeaderAndIsr, StopReplica, UpdateMetadata, ControlledShutdown: ZK brokers only. */
const ZK_ONLY_APIS = [4, 5, 6, 7];
const CLUSTER_AUTHORIZATION_FAILED = 31;

/**
 * Reads a flexible-version tagged-field section. KafkaJS's own
 * `readTaggedFields` treats the size as compact (N+1) and drifts by a byte, so
 * it is only safe when there are no tags.
 */
function readTags(d: Dec): Record<number, Buffer> {
  const tags: Record<number, Buffer> = {};
  const count = d.readUVarInt();
  for (let i = 0; i < count; i++) {
    const tag = d.readUVarInt();
    const size = d.readUVarInt();
    tags[tag] = d.buffer.subarray(d.offset, d.offset + size);
    d.offset += size;
  }
  return tags;
}

const list = <T>(d: Dec, reader: (d: Dec) => T): T[] => d.readUVarIntArray(reader) ?? [];
const timestamp = (d: Dec) => {
  const ms = Number(d.readInt64());
  return ms > 0 ? ms : undefined;
};

/** ApiVersions v3 body (response header v0): the finalized features (tag 2). */
export function decodeFinalizedFeatures(raw: Buffer): FinalizedFeature[] {
  const d: Dec = new Decoder(raw);
  d.readInt16(); // error code
  list(d, (a) => {
    a.readInt16();
    a.readInt16();
    a.readInt16();
    readTags(a);
  });
  d.readInt32(); // throttle time
  const finalized = readTags(d)[2];
  if (!finalized) {
    return [];
  }
  return list(new Decoder(finalized), (f) => {
    const feature = {
      name: f.readUVarIntString() ?? "",
      maxVersion: f.readInt16(),
      minVersion: f.readInt16(),
    };
    readTags(f);
    return feature;
  });
}

export interface RawReplica {
  nodeId: number;
  logEndOffset: number;
  lastFetchTimestamp?: number;
  lastCaughtUpTimestamp?: number;
}

export interface RawQuorum {
  errorCode: number;
  leaderId: number;
  leaderEpoch: number;
  highWatermark: number;
  voters: RawReplica[];
  observers: RawReplica[];
  /** node id → "host:port" controller endpoints (v2+). */
  endpoints: Record<number, string[]>;
}

/** DescribeQuorum v0–v2 body (response header v1) for `__cluster_metadata-0`. */
export function decodeQuorum(raw: Buffer, version: number): RawQuorum {
  const d: Dec = new Decoder(raw);
  readTags(d); // response header v1
  let errorCode = d.readInt16();
  if (version >= 2) d.readUVarIntString();
  const replica = (r: Dec): RawReplica => {
    const nodeId = r.readInt32();
    if (version >= 2) r.offset += 16; // directory id (uuid)
    const replicaState: RawReplica = { nodeId, logEndOffset: Number(r.readInt64()) };
    if (version >= 1) {
      replicaState.lastFetchTimestamp = timestamp(r);
      replicaState.lastCaughtUpTimestamp = timestamp(r);
    }
    readTags(r);
    return replicaState;
  };
  const quorum: RawQuorum = {
    errorCode,
    leaderId: -1,
    leaderEpoch: -1,
    highWatermark: -1,
    voters: [],
    observers: [],
    endpoints: {},
  };
  list(d, (t) => {
    t.readUVarIntString();
    list(t, (p) => {
      p.readInt32();
      errorCode = errorCode || p.readInt16();
      if (version >= 2) p.readUVarIntString();
      quorum.leaderId = p.readInt32();
      quorum.leaderEpoch = p.readInt32();
      quorum.highWatermark = Number(p.readInt64());
      quorum.voters = list(p, replica);
      quorum.observers = list(p, replica);
      readTags(p);
    });
    readTags(t);
  });
  quorum.errorCode = errorCode;
  if (version >= 2) {
    list(d, (n) => {
      const nodeId = n.readInt32();
      quorum.endpoints[nodeId] = list(n, (l) => {
        l.readUVarIntString(); // listener name
        const host = l.readUVarIntString();
        const port = l.readInt16() & 0xffff;
        readTags(l);
        return `${host}:${port}`;
      });
      readTags(n);
    });
  }
  return quorum;
}

const apiVersionsRequest = {
  request: {
    apiKey: API_VERSIONS,
    apiVersion: 3,
    apiName: "ApiVersions",
    encode: async () =>
      new Encoder()
        .writeUVarIntBytes() // request header v2 tags
        .writeUVarIntString("streamlens")
        .writeUVarIntString("1")
        .writeUVarIntBytes(),
  },
  response: { decode: async (raw: Buffer) => raw, parse: async (raw: Buffer) => raw },
};

function describeQuorumRequest(version: number) {
  const partition = new Encoder().writeInt32(0).writeUVarIntBytes();
  const topic = new Encoder()
    .writeUVarIntString("__cluster_metadata")
    .writeUVarIntArray([partition])
    .writeUVarIntBytes();
  return {
    request: {
      apiKey: DESCRIBE_QUORUM,
      apiVersion: version,
      apiName: "DescribeQuorum",
      encode: async () =>
        new Encoder().writeUVarIntBytes().writeUVarIntArray([topic]).writeUVarIntBytes(),
    },
    response: { decode: async (raw: Buffer) => raw, parse: async (raw: Buffer) => raw },
  };
}

export interface MetadataInput {
  clusterId: string;
  apiKeys: number[];
  brokerIds: number[];
  metadataControllerId: number | null;
  features: FinalizedFeature[];
  quorum?: RawQuorum;
  /** Set when DescribeQuorum was not answered with data. */
  quorumStatus: ClusterMetadata["quorumStatus"];
  error?: string;
  now: Date;
}

/** Mode detection, node roles and lag. Pure, so it is unit-testable. */
export function buildMetadata(input: MetadataInput): ClusterMetadata {
  const evidence: ModeEvidence[] = [];
  if (input.quorum) evidence.push("describeQuorum");
  if (input.features.some((f) => f.name === "metadata.version")) evidence.push("metadataVersion");
  const zk = ZK_ONLY_APIS.some((k) => input.apiKeys.includes(k));
  if (zk) evidence.push("zkApis");

  const kraft = evidence.some((e) => e !== "zkApis");
  // Mixed evidence = ZK→KRaft migration in progress: don't pick a side.
  const mode: ClusterMode = kraft && zk ? "unknown" : kraft ? "kraft" : zk ? "zookeeper" : "unknown";

  const brokers = new Set(input.brokerIds);
  const q = input.quorum;
  const toNode = (r: RawReplica, voter: boolean): QuorumNode => ({
    ...r,
    voter,
    role: !voter ? "broker" : brokers.has(r.nodeId) ? "combined" : "controller",
    lag: Math.max(0, q!.highWatermark - r.logEndOffset),
    endpoints: q!.endpoints[r.nodeId],
  });

  return {
    clusterId: input.clusterId,
    mode,
    evidence,
    // On KRaft the Metadata API's controllerId is a random broker; only the
    // quorum leader is the real active controller.
    controllerId:
      mode === "zookeeper" ? input.metadataControllerId ?? undefined : q?.leaderId,
    quorum: q && {
      leaderId: q.leaderId,
      leaderEpoch: q.leaderEpoch,
      highWatermark: q.highWatermark,
      nodes: [
        ...q.voters.map((r) => toNode(r, true)),
        ...q.observers.map((r) => toNode(r, false)),
      ].sort((a, b) => a.nodeId - b.nodeId),
    },
    features: input.features,
    quorumStatus: input.quorumStatus,
    error: input.error,
    fetchedAt: input.now.toISOString(),
  };
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Describes the cluster's control plane over a short-lived raw connection.
 * Individual call failures land in the result; only a failure to connect at
 * all throws.
 */
// ponytail: one connection per call; keep a pooled raw Cluster per cluster if auto-refresh is added.
export async function describeClusterMetadata(
  kafka: Kafka,
  clusterId: string
): Promise<ClusterMetadata> {
  const createCluster = Object.getOwnPropertySymbols(kafka).find(
    (s) => s.description === "private:Kafka:createCluster"
  );
  if (!createCluster) {
    throw new Error("Unsupported kafkajs version: internal cluster factory not found.");
  }
  const cluster = (kafka as unknown as Record<symbol, (o: object) => {
    connect(): Promise<void>;
    disconnect(): Promise<void>;
    brokerPool: { seedBroker: RawBroker };
  }>)[createCluster]({ metadataMaxAge: 300_000 });

  try {
    await cluster.connect();
    const broker = cluster.brokerPool.seedBroker;
    const quorumVersion = broker.versions[DESCRIBE_QUORUM]?.maxVersion;
    const [metadata, features, quorumResult] = await Promise.all([
      broker.metadata([]),
      broker.connectionPool
        .send(apiVersionsRequest)
        .then((raw) => decodeFinalizedFeatures(raw as Buffer))
        .catch((): FinalizedFeature[] => []),
      quorumVersion == null
        ? undefined
        : broker.connectionPool
            .send(describeQuorumRequest(Math.min(quorumVersion, 2)))
            .then((raw) => decodeQuorum(raw as Buffer, Math.min(quorumVersion, 2)))
            .catch((err: unknown) => errorText(err)),
    ]);

    let quorum: RawQuorum | undefined;
    let quorumStatus: ClusterMetadata["quorumStatus"] = "unsupported";
    let error: string | undefined;
    if (typeof quorumResult === "string") {
      quorumStatus = "error";
      error = quorumResult;
    } else if (quorumResult?.errorCode === CLUSTER_AUTHORIZATION_FAILED) {
      quorumStatus = "unauthorized";
    } else if (quorumResult?.errorCode) {
      quorumStatus = "error";
      error = createErrorFromCode(quorumResult.errorCode).message;
    } else if (quorumResult) {
      quorum = quorumResult;
      quorumStatus = "ok";
    }

    return buildMetadata({
      clusterId,
      apiKeys: Object.keys(broker.versions).map(Number),
      brokerIds: metadata.brokers.map((b) => b.nodeId),
      metadataControllerId: metadata.controllerId,
      features,
      quorum,
      quorumStatus,
      error,
      now: new Date(),
    });
  } finally {
    await cluster.disconnect().catch(() => undefined);
  }
}

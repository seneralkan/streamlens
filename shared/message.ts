/**
 * Shared message-consumer and serialization types used by both the extension
 * host and the webview.
 */

/** Identifier for a key/value deserializer. */
export type DeserializerId =
  | "auto"
  | "string"
  | "json"
  | "hex"
  | "base64"
  | "avro"
  | "protobuf"
  | "schema-registry";

/**
 * Human labels for the deserializer picker. Format names are not translated;
 * the webview localises "auto" via the `serde.auto` i18n key.
 */
export const DESERIALIZER_LABELS: Record<DeserializerId, string> = {
  auto: "Auto",
  string: "String (UTF-8)",
  json: "JSON",
  hex: "Hex",
  base64: "Base64",
  avro: "Avro",
  protobuf: "Protobuf",
  "schema-registry": "Schema Registry (auto)",
};

/** Where to start reading when a consume session begins. */
export type ConsumePosition =
  | { type: "latest" }
  | { type: "earliest" }
  | { type: "offset"; offset: string }
  | { type: "timestamp"; timestamp: number }
  /** The last `count` records of each partition. */
  | { type: "tail"; count: number }
  /** Explicit start offset per partition; unlisted partitions start at the end. */
  | { type: "offsets"; offsets: Record<number, string> };

/** Advanced KafkaJS consumer tuning, all optional. */
export interface ConsumeAdvanced {
  /** Max time the broker waits to fill a fetch (fetch.max.wait.ms). */
  maxWaitTimeInMs?: number;
  /** Max total bytes per fetch (fetch.max.bytes). */
  maxBytes?: number;
  /** Max bytes per partition per fetch (max.partition.fetch.bytes). */
  maxBytesPerPartition?: number;
}

/** Options for starting a live consume session. */
export interface ConsumeOptions {
  clusterId: string;
  topic: string;
  keyDeserializer: DeserializerId;
  valueDeserializer: DeserializerId;
  position: ConsumePosition;
  /** Restrict to a single partition; -1 or undefined means all partitions. */
  partition?: number;
  /** Max messages retained in the viewer ring buffer. */
  maxMessages: number;
  /** Auto-stop after this many records are received; undefined = unlimited. */
  limit?: number;
  /** Avro schema (JSON) or Protobuf schema (.proto text) for the value. */
  valueSchema?: string;
  /** Avro/Protobuf schema for the key. */
  keySchema?: string;
  /** Fully-qualified Protobuf message type for the value (e.g. "pkg.Msg"). */
  valueProtoType?: string;
  /** Fully-qualified Protobuf message type for the key. */
  keyProtoType?: string;
  /** Advanced consumer tuning. */
  advanced?: ConsumeAdvanced;
}

/** A decoded key/value/header field. */
export interface DecodedField {
  /** Rendered text (UTF-8, pretty JSON, hex, …). Null when the source was null. */
  text: string | null;
  /** The format actually used to decode. */
  format: DeserializerId | "null";
  /** Present when decoding failed; text falls back to hex. */
  error?: string;
}

/** A single consumed message, decoded and ready for display. */
export interface ConsumedMessage {
  partition: number;
  offset: string;
  /** Epoch millis as a string, as Kafka reports it. */
  timestamp: string;
  key: DecodedField;
  value: DecodedField;
  headers: { key: string; value: string }[];
  /** Approximate size in bytes (key + value). */
  size: number;
}

/** Live status of the consume session. */
export type ConsumeState = "idle" | "starting" | "running" | "stopped" | "error";

/** Status update pushed to the viewer. */
export interface ConsumeStatus {
  state: ConsumeState;
  /** Total messages received this session (before ring-buffer trimming). */
  received: number;
  /** Partitions being read from. */
  partitions?: number[];
  error?: string;
}

// ---------------------------------------------------------------------------
// Producer
// ---------------------------------------------------------------------------

/** A key/value header pair entered in the producer. */
export interface ProduceHeader {
  key: string;
  value: string;
}

/** Compression codecs supported for producing. gzip is built into KafkaJS;
 * snappy is registered via a pure-JS codec at activation. */
export type CompressionId = "none" | "gzip" | "snappy";

/** Manual sends a batch once; auto repeats on an interval until stopped. */
export type ProduceMode = "manual" | "auto";

/** Producer acknowledgement level. Maps to Kafka acks 0 / 1 / -1. */
export type AckLevel = "none" | "leader" | "all";

/** Options for a produce action. */
export interface ProduceOptions {
  clusterId: string;
  topic: string;
  keySerializer: DeserializerId;
  valueSerializer: DeserializerId;
  key: string;
  value: string;
  headers: ProduceHeader[];
  /** Number of records to send per produce cycle. */
  recordsAtATime: number;
  generateRandomKeys: boolean;
  generateRandomValues: boolean;
  mode: ProduceMode;
  /** Target partition, or undefined for the default partitioner (All). */
  partition?: number;
  compression: CompressionId;
  idempotent: boolean;
  /** Acknowledgements to wait for. Forced to "all" when idempotent. */
  acks: AckLevel;
  /** Avro/Protobuf schema material. */
  keySchema?: string;
  valueSchema?: string;
  keyProtoType?: string;
  valueProtoType?: string;
}

/** A saved producer "event" preset for quick reuse during local development. */
export interface ProducerPreset {
  /** Stable id (generated on save). */
  id: string;
  /** User-facing label. */
  name: string;
  /** Epoch millis when the preset was saved. */
  createdAt: number;
  keySerializer: DeserializerId;
  valueSerializer: DeserializerId;
  key: string;
  value: string;
  headers: ProduceHeader[];
  headersMode: "pairs" | "json";
  headersJson: string;
  /** Target partition as entered in the form ("" = default partitioner). */
  partition: string;
  compression: CompressionId;
  acks: AckLevel;
  keySchema?: string;
  valueSchema?: string;
  keyProtoType?: string;
  valueProtoType?: string;
}

/** A record that was produced (or failed to), shown in the producer log. */
export interface ProducedRecord {
  topic: string;
  partition: number;
  offset: string;
  timestamp: string;
  key: string | null;
  value: string | null;
  /** Headers that were sent with the record. */
  headers: { key: string; value: string }[];
  /** Send round-trip duration in milliseconds. */
  durationMs: number;
  size: number;
  error?: string;
}

/** Live status of the producer. */
export type ProduceState = "idle" | "producing" | "running" | "stopped" | "error";

/** Status update pushed to the producer view. */
export interface ProduceStatus {
  state: ProduceState;
  /** Total records produced this session. */
  produced: number;
  error?: string;
}


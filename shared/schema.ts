/**
 * Shared Schema Registry types used by both the extension host and the webview.
 *
 * Modelled on the Confluent Schema Registry REST API. Avro is the default
 * schema type (Confluent omits `schemaType` for Avro).
 */

/** Schema formats supported by the registry. */
export type SchemaType = "AVRO" | "PROTOBUF" | "JSON";

/** A reference from one schema to another registered schema. */
export interface SchemaReference {
  name: string;
  subject: string;
  version: number;
}

/** A concrete schema version under a subject. */
export interface SchemaVersionInfo {
  subject: string;
  version: number;
  /** Globally-unique schema id. */
  id: number;
  schemaType: SchemaType;
  /** The raw schema text (JSON for Avro/JSON Schema, proto text for Protobuf). */
  schema: string;
  references: SchemaReference[];
}

/** A subject with its available versions and current (latest) schema. */
export interface SubjectDetail {
  subject: string;
  versions: number[];
  current: SchemaVersionInfo;
  /** Effective compatibility level, if resolvable. */
  compatibility?: string;
}

/** Lightweight subject entry for the tree/list. */
export interface SubjectSummary {
  subject: string;
  latestVersion: number;
  schemaType: SchemaType;
}

/** The key/value schemas resolved for a topic via TopicNameStrategy. */
export interface TopicSchemas {
  topic: string;
  /** False when the cluster has no schemaRegistryUrl configured. */
  registryConfigured: boolean;
  /** Set when the registry could not be reached or returned an error. */
  error?: string;
  key?: SchemaVersionInfo;
  value?: SchemaVersionInfo;
}

/** Result of a compatibility check against a subject. */
export interface CompatibilityResult {
  compatible: boolean;
  messages?: string[];
}

/** Compatibility levels supported by the Confluent Schema Registry. */
export type CompatibilityLevel =
  | "BACKWARD"
  | "BACKWARD_TRANSITIVE"
  | "FORWARD"
  | "FORWARD_TRANSITIVE"
  | "FULL"
  | "FULL_TRANSITIVE"
  | "NONE";

/** Ordered list of selectable compatibility levels. */
export const COMPATIBILITY_LEVELS: CompatibilityLevel[] = [
  "BACKWARD",
  "BACKWARD_TRANSITIVE",
  "FORWARD",
  "FORWARD_TRANSITIVE",
  "FULL",
  "FULL_TRANSITIVE",
  "NONE",
];

/** Result of validating raw schema text (host-side, per schema type). */
export interface SchemaValidationResult {
  valid: boolean;
  error?: string;
}

/** Result of registering a new schema version under a subject. */
export interface SchemaRegisterResult {
  ok: boolean;
  subject: string;
  id?: number;
  error?: string;
}

/** Result of a compatibility check, annotated with the subject + level used. */
export interface CompatibilityCheckResult extends CompatibilityResult {
  subject: string;
  level?: string;
}

/** Human-readable label for a schema type. */
export const SCHEMA_TYPE_LABEL: Record<SchemaType, string> = {
  AVRO: "Avro",
  PROTOBUF: "Protobuf",
  JSON: "JSON Schema",
};

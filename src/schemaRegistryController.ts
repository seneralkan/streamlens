import { l10n } from "vscode";
import * as avro from "avsc";
import * as protobuf from "protobufjs";
import type { ConnectionStore } from "./connections/connectionStore";
import { SchemaRegistryClient } from "./kafka/schemaRegistryClient";
import type {
  CompatibilityCheckResult,
  SchemaRegisterResult,
  SchemaType,
  SchemaValidationResult,
  SubjectDetail,
  SubjectSummary,
  TopicSchemas,
} from "../shared/schema";

/**
 * Coordinates Schema Registry access for a cluster. Resolves a
 * {@link SchemaRegistryClient} from the cluster's stored connection
 * (`schemaRegistryUrl`) and secret (`schemaRegistryAuth`), caching one client
 * per cluster for the session.
 */
export class SchemaRegistryController {
  private readonly clients = new Map<string, SchemaRegistryClient>();

  constructor(private readonly store: ConnectionStore) {}

  /** True when the cluster has a Schema Registry URL configured. */
  isConfigured(clusterId: string): boolean {
    return !!this.store.get(clusterId)?.schemaRegistryUrl?.trim();
  }

  private async resolveClient(
    clusterId: string
  ): Promise<SchemaRegistryClient | undefined> {
    const existing = this.clients.get(clusterId);
    if (existing) {
      return existing;
    }
    const connection = this.store.get(clusterId);
    const url = connection?.schemaRegistryUrl?.trim();
    if (!url) {
      return undefined;
    }
    const secrets = await this.store.getSecrets(clusterId);
    const client = new SchemaRegistryClient(url, secrets?.schemaRegistryAuth);
    this.clients.set(clusterId, client);
    return client;
  }

  private async requireClient(
    clusterId: string
  ): Promise<SchemaRegistryClient> {
    const client = await this.resolveClient(clusterId);
    if (!client) {
      throw new Error(l10n.t("No Schema Registry configured for this cluster."));
    }
    return client;
  }

  /** Lists subject summaries (latest version + type) for the registry. */
  async listSubjects(clusterId: string): Promise<SubjectSummary[]> {
    const client = await this.requireClient(clusterId);
    return client.listSubjectSummaries();
  }

  /** Full detail for a single subject. */
  async subjectDetail(
    clusterId: string,
    subject: string
  ): Promise<SubjectDetail> {
    const client = await this.requireClient(clusterId);
    return client.subjectDetail(subject);
  }

  /** A specific version's schema for a subject. */
  async subjectVersion(clusterId: string, subject: string, version: number) {
    const client = await this.requireClient(clusterId);
    return client.getVersion(subject, version);
  }

  /**
   * Resolves the key/value schemas for a topic using Confluent
   * TopicNameStrategy (`<topic>-key`, `<topic>-value`). Never throws for a
   * missing registry or missing subjects — returns a descriptive result.
   */
  async topicSchemas(clusterId: string, topic: string): Promise<TopicSchemas> {
    if (!this.isConfigured(clusterId)) {
      return { topic, registryConfigured: false };
    }
    try {
      const client = await this.requireClient(clusterId);
      const [key, value] = await Promise.all([
        client.tryLatest(`${topic}-key`),
        client.tryLatest(`${topic}-value`),
      ]);
      // Fallback for non-standard naming: some registries hold the value
      // schema under a bare `<topic>` subject (not TopicNameStrategy's
      // `<topic>-value`). Use it when the standard subject is absent.
      const resolvedValue = value ?? (await client.tryLatest(topic));
      return { topic, registryConfigured: true, key, value: resolvedValue };
    } catch (err) {
      return {
        topic,
        registryConfigured: true,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /** Resolves a schema by its global id (used by the auto deserializer). */
  async schemaById(clusterId: string, id: number) {
    const client = await this.resolveClient(clusterId);
    return client?.getById(id);
  }

  /**
   * Validates raw schema text for the given type using the same libraries the
   * (de)serializers use: avsc for Avro, protobufjs for Protobuf, and a JSON
   * parse for JSON Schema. Returns a structured result instead of throwing.
   */
  validateSchema(
    schemaType: SchemaType,
    schema: string
  ): SchemaValidationResult {
    const text = schema.trim();
    if (text === "") {
      return { valid: false, error: l10n.t("Schema is empty.") };
    }
    try {
      if (schemaType === "AVRO") {
        avro.Type.forSchema(JSON.parse(text));
      } else if (schemaType === "PROTOBUF") {
        protobuf.parse(text, { keepCase: true });
      } else {
        const parsed = JSON.parse(text);
        if (typeof parsed !== "object" || parsed === null) {
          return {
            valid: false,
            error: l10n.t("A JSON Schema must be a JSON object."),
          };
        }
      }
      return { valid: true };
    } catch (err) {
      return {
        valid: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * Checks whether a schema is compatible with a subject's latest version.
   * Optionally sets the subject's compatibility level first (so callers can
   * test BACKWARD vs FORWARD). New subjects (no versions) are always compatible.
   */
  async checkCompatibility(
    clusterId: string,
    subject: string,
    schema: string,
    schemaType: SchemaType,
    level?: string
  ): Promise<CompatibilityCheckResult> {
    const client = await this.requireClient(clusterId);
    if (level) {
      await client.setCompatibility(subject, level);
    }
    const versions = await client.listVersions(subject).catch(() => []);
    if (versions.length === 0) {
      return {
        subject,
        compatible: true,
        level,
        messages: [l10n.t("New subject — no prior version to check against.")],
      };
    }
    const result = await client.checkCompatibility(subject, schema, schemaType);
    return { ...result, subject, level };
  }

  /** Registers a new schema version under a subject. Never throws. */
  async registerSchema(
    clusterId: string,
    subject: string,
    schema: string,
    schemaType: SchemaType
  ): Promise<SchemaRegisterResult> {
    try {
      const client = await this.requireClient(clusterId);
      const id = await client.registerSchema(subject, schema, schemaType);
      return { ok: true, subject, id };
    } catch (err) {
      return {
        ok: false,
        subject,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * Deletes a subject (and all versions) from the registry. Permanent removal
   * lets the same subject be re-created cleanly afterwards.
   */
  async deleteSubject(
    clusterId: string,
    subject: string
  ): Promise<{ ok: boolean; subject: string; error?: string }> {
    try {
      const client = await this.requireClient(clusterId);
      await client.deleteSubject(subject, true);
      return { ok: true, subject };
    } catch (err) {
      return {
        ok: false,
        subject,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * Latest schema for a subject (id + schema + type), or undefined when the
   * registry is unconfigured or the subject does not exist. Used by the
   * schema-aware producer to encode + frame values.
   */
  async schemaForSubject(clusterId: string, subject: string) {
    if (!this.isConfigured(clusterId)) {
      return undefined;
    }
    const client = await this.resolveClient(clusterId);
    return client?.tryLatest(subject);
  }

  /** Drops the cached client for a cluster (e.g. on disconnect/edit). */
  forget(clusterId: string): void {
    this.clients.delete(clusterId);
  }
}

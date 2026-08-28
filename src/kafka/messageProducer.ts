import { randomUUID } from "crypto";
import { CompressionTypes } from "kafkajs";
import { l10n } from "vscode";
import type { Kafka, Message, Producer } from "kafkajs";
import type {
  ProduceOptions,
  ProduceStatus,
  ProducedRecord,
} from "../../shared/message";
import {
  encodeField,
  encodeRegistryField,
  randomRegistryValue,
  type ResolvedSchema,
} from "../serialization/serializers";

/** Resolves the latest registry schema for a subject (for schema-aware produce). */
export type ProducerSchemaResolver = (
  subject: string
) => Promise<ResolvedSchema | undefined>;

/** Callbacks the producer session uses to stream results to the panel. */
export interface ProducerSessionCallbacks {
  onRecords(records: ProducedRecord[]): void;
  onStatus(status: ProduceStatus): void;
}

const AUTO_INTERVAL_MS = 1000;

const COMPRESSION: Record<string, CompressionTypes> = {
  none: CompressionTypes.None,
  gzip: CompressionTypes.GZIP,
  snappy: CompressionTypes.Snappy,
};

/** Maps the UI ack level to KafkaJS acks (-1 = all, 1 = leader, 0 = none). */
const ACKS: Record<string, number> = {
  none: 0,
  leader: 1,
  all: -1,
};

/**
 * Owns a producer for one topic. Supports manual (one batch) and auto
 * (repeating batches on an interval) modes. Encoding happens on the host and
 * per-record send durations are measured for the producer log.
 */
export class MessageProducerSession {
  private producer: Producer | undefined;
  private autoTimer: NodeJS.Timeout | undefined;
  private produced = 0;
  private stopped = false;
  private sending = false;

  constructor(
    private readonly kafka: Kafka,
    private readonly options: ProduceOptions,
    private readonly callbacks: ProducerSessionCallbacks,
    private readonly schemaResolver?: ProducerSchemaResolver
  ) {}

  /** Connects, produces once (manual) or starts the auto loop. */
  async start(): Promise<void> {
    this.callbacks.onStatus({ state: "producing", produced: 0 });

    this.producer = this.kafka.producer({
      idempotent: this.options.idempotent,
      allowAutoTopicCreation: false,
    });
    await this.producer.connect();

    // Send an initial batch immediately for both modes.
    await this.produceBatch();

    if (this.options.mode === "auto" && !this.stopped) {
      this.callbacks.onStatus({ state: "running", produced: this.produced });
      this.autoTimer = setInterval(() => {
        void this.produceBatch();
      }, AUTO_INTERVAL_MS);
    } else {
      await this.stop("stopped");
    }
  }

  /** Encodes and sends one batch of `recordsAtATime` records. */
  private async produceBatch(): Promise<void> {
    if (this.stopped || this.sending || !this.producer) {
      return;
    }
    this.sending = true;
    try {
      const count = Math.max(1, this.options.recordsAtATime);
      const messages: Message[] = [];
      const encoded: { key: string | null; value: string | null; size: number }[] =
        [];

      // Headers are the same for every record in a batch; compute once.
      const sentHeaders = this.options.headers.filter(
        (h) => h.key.trim() !== ""
      );

      // Resolve registry schemas once per batch when schema-aware serializers
      // are selected. Failure to resolve surfaces as a produce error.
      const keyRegistry =
        this.options.keySerializer === "schema-registry"
          ? await this.resolveSchema(`${this.options.topic}-key`)
          : undefined;
      const valueRegistry =
        this.options.valueSerializer === "schema-registry"
          ? await this.resolveValueSchema()
          : undefined;

      for (let i = 0; i < count; i++) {
        const keyText = this.options.generateRandomKeys
          ? keyRegistry
            ? randomRegistryValue(keyRegistry)
            : randomUUID()
          : this.options.key;
        const valueText = this.options.generateRandomValues
          ? valueRegistry
            ? randomRegistryValue(valueRegistry)
            : this.randomValue(i)
          : this.options.value;

        const keyBuf = keyRegistry
          ? encodeRegistryField(keyText, keyRegistry)
          : encodeField(keyText, this.options.keySerializer, {
              schema: this.options.keySchema,
              protoType: this.options.keyProtoType,
            });
        const valueBuf = valueRegistry
          ? encodeRegistryField(valueText, valueRegistry)
          : encodeField(valueText, this.options.valueSerializer, {
              schema: this.options.valueSchema,
              protoType: this.options.valueProtoType,
            });

        const message: Message = { key: keyBuf, value: valueBuf };
        if (this.options.partition != null && this.options.partition >= 0) {
          message.partition = this.options.partition;
        }
        if (sentHeaders.length > 0) {
          message.headers = Object.fromEntries(
            sentHeaders.map((h) => [h.key, h.value])
          );
        }
        messages.push(message);
        encoded.push({
          key: keyBuf ? keyText : null,
          value: valueBuf ? valueText : null,
          size: (keyBuf?.length ?? 0) + (valueBuf?.length ?? 0),
        });
      }

      const startedAt = Date.now();
      const metadata = await this.producer.send({
        topic: this.options.topic,
        messages,
        compression: COMPRESSION[this.options.compression] ?? CompressionTypes.None,
        // Idempotent producers require acks=all; the option is forced to "all"
        // in the UI, but guard here too so the broker never rejects the send.
        acks: this.options.idempotent
          ? -1
          : ACKS[this.options.acks] ?? -1,
      });
      const durationMs = Date.now() - startedAt;

      // Map results back to records. send() returns one entry per partition
      // written to with a baseOffset; approximate per-record offsets.
      const records = this.buildRecords(
        encoded,
        metadata,
        durationMs,
        sentHeaders
      );
      this.produced += records.length;
      this.callbacks.onRecords(records);
      this.callbacks.onStatus({
        state: this.options.mode === "auto" ? "running" : "producing",
        produced: this.produced,
      });
    } catch (err) {
      const message = toMessage(err);
      this.callbacks.onStatus({ state: "error", produced: this.produced, error: message });
      // Stop the auto loop on error.
      if (this.options.mode === "auto") {
        await this.stop("error");
      }
    } finally {
      this.sending = false;
    }
  }

  /**
   * Resolves the latest registry schema for a subject, throwing a descriptive
   * error when the registry is unavailable or the subject is missing.
   */
  private async resolveSchema(subject: string): Promise<ResolvedSchema> {
    if (!this.schemaResolver) {
      throw new Error(
        l10n.t("Schema Registry is not configured for this cluster.")
      );
    }
    const resolved = await this.schemaResolver(subject);
    if (!resolved) {
      throw new Error(
        l10n.t('No schema registered for subject "{0}".', subject)
      );
    }
    return resolved;
  }

  /**
   * Resolves the value schema for the topic. Prefers the TopicNameStrategy
   * subject `<topic>-value`, then falls back to a bare `<topic>` subject to
   * support non-standard registrations (mirrors the topic-detail resolver).
   */
  private async resolveValueSchema(): Promise<ResolvedSchema> {
    if (!this.schemaResolver) {
      throw new Error(
        l10n.t("Schema Registry is not configured for this cluster.")
      );
    }
    const preferred = `${this.options.topic}-value`;
    const bySubject = await this.schemaResolver(preferred);
    if (bySubject) {
      return bySubject;
    }
    const byTopic = await this.schemaResolver(this.options.topic);
    if (byTopic) {
      return byTopic;
    }
    throw new Error(
      l10n.t('No schema registered for subject "{0}".', preferred)
    );
  }

  /** Builds display records, distributing base offsets across the batch. */
  private buildRecords(
    encoded: { key: string | null; value: string | null; size: number }[],
    metadata: { partition: number; baseOffset?: string; offset?: string; timestamp?: string }[],
    durationMs: number,
    headers: { key: string; value: string }[]
  ): ProducedRecord[] {
    const now = String(Date.now());
    // Single partition write is the common case: increment from baseOffset.
    const first = metadata[0];
    const base = first?.baseOffset ?? first?.offset;
    return encoded.map((e, i) => ({
      topic: this.options.topic,
      partition: first?.partition ?? this.options.partition ?? 0,
      offset: base != null ? String(Number(base) + i) : "-",
      timestamp: first?.timestamp ?? now,
      key: e.key,
      value: e.value,
      headers,
      durationMs,
      size: e.size,
    }));
  }

  /** Generates a random value appropriate to the value serializer. */
  private randomValue(index: number): string {
    if (this.options.valueSerializer === "json") {
      return JSON.stringify({
        id: randomUUID(),
        n: index,
        ts: Date.now(),
        value: Math.random(),
      });
    }
    return randomUUID();
  }

  /** Stops the session (auto loop + producer). Idempotent. */
  async stop(
    state: "stopped" | "error" = "stopped"
  ): Promise<void> {
    if (this.stopped) {
      return;
    }
    this.stopped = true;
    if (this.autoTimer) {
      clearInterval(this.autoTimer);
      this.autoTimer = undefined;
    }
    if (this.producer) {
      try {
        await this.producer.disconnect();
      } catch {
        // best effort
      }
    }
    this.callbacks.onStatus({ state, produced: this.produced });
  }
}

function toMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

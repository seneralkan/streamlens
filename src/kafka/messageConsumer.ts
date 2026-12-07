import { randomUUID } from "crypto";
import type { Admin, Consumer, Kafka } from "kafkajs";
import type {
  ConsumeOptions,
  ConsumeStatus,
  ConsumedMessage,
} from "../../shared/message";
import {
  decodeMessage,
  decodeMessageAsync,
  needsSchemaRegistry,
  type MessageDecodeContext,
  type SchemaResolver,
} from "../serialization";

/** Callbacks the session uses to stream results back to the panel. */
export interface ConsumerSessionCallbacks {
  onBatch(messages: ConsumedMessage[]): void;
  onStatus(status: ConsumeStatus): void;
}

const FLUSH_INTERVAL_MS = 150;
const FLUSH_THRESHOLD = 250;

/**
 * Owns a single live consume session backed by an ephemeral KafkaJS consumer
 * group. Messages are decoded on the host and streamed to the panel in small
 * batches to avoid flooding the webview. Seeking positions the consumer per
 * partition before streaming.
 */
export class MessageConsumerSession {
  private consumer: Consumer | undefined;
  private readonly groupId = `streamlens-viewer-${randomUUID()}`;
  private buffer: ConsumedMessage[] = [];
  private flushTimer: NodeJS.Timeout | undefined;
  private received = 0;
  private stopped = false;
  private readonly decodeCtx: MessageDecodeContext;

  constructor(
    private readonly kafka: Kafka,
    private readonly admin: Admin,
    private readonly options: ConsumeOptions,
    private readonly callbacks: ConsumerSessionCallbacks,
    private readonly schemaResolver?: SchemaResolver
  ) {
    this.decodeCtx = {
      keyDeserializer: options.keyDeserializer,
      valueDeserializer: options.valueDeserializer,
      keyCtx: {
        schema: options.keySchema,
        protoType: options.keyProtoType,
      },
      valueCtx: {
        schema: options.valueSchema,
        protoType: options.valueProtoType,
      },
    };
  }

  /** Starts consuming. Resolves once streaming has begun. */
  async start(): Promise<void> {
    this.callbacks.onStatus({ state: "starting", received: 0 });

    const targetPartition =
      this.options.partition != null && this.options.partition >= 0
        ? this.options.partition
        : undefined;

    // Resolve per-partition start offsets before streaming.
    const seekPlan = await this.buildSeekPlan(targetPartition);

    this.consumer = this.kafka.consumer({
      groupId: this.groupId,
      // Short session timeout so an abandoned viewer group frees up quickly.
      sessionTimeout: 10000,
      // Only this ephemeral group; no rebalancing concerns.
      allowAutoTopicCreation: false,
      maxWaitTimeInMs: this.options.advanced?.maxWaitTimeInMs,
      maxBytes: this.options.advanced?.maxBytes,
      maxBytesPerPartition: this.options.advanced?.maxBytesPerPartition,
    });

    await this.consumer.connect();
    await this.consumer.subscribe({
      topics: [this.options.topic],
      fromBeginning: true,
    });

    await this.consumer.run({
      autoCommit: false,
      eachMessage: async ({ partition, message }) => {
        if (this.stopped) {
          return;
        }
        if (targetPartition != null && partition !== targetPartition) {
          return;
        }
        this.received += 1;
        const useRegistry =
          this.schemaResolver !== undefined &&
          needsSchemaRegistry(this.decodeCtx);
        const decoded = useRegistry
          ? await decodeMessageAsync(
              partition,
              message,
              this.decodeCtx,
              this.schemaResolver!
            )
          : decodeMessage(partition, message, this.decodeCtx);
        this.buffer.push(decoded);
        if (this.buffer.length >= FLUSH_THRESHOLD) {
          this.flush();
        }
        // Auto-stop when the configured record limit is reached.
        if (
          this.options.limit != null &&
          this.received >= this.options.limit
        ) {
          void this.stop();
        }
      },
    });

    // Apply seeks after run() so assignments exist.
    for (const s of seekPlan) {
      this.consumer.seek({
        topic: this.options.topic,
        partition: s.partition,
        offset: s.offset,
      });
    }

    this.flushTimer = setInterval(() => this.flush(), FLUSH_INTERVAL_MS);
    this.callbacks.onStatus({
      state: "running",
      received: this.received,
      partitions: seekPlan.map((s) => s.partition),
    });
  }

  /**
   * Builds the list of (partition, offset) seeks. For a single-partition
   * session, non-selected partitions are moved to their high water mark so they
   * yield no backlog.
   */
  private async buildSeekPlan(
    targetPartition: number | undefined
  ): Promise<{ partition: number; offset: string }[]> {
    const topicOffsets = await this.admin.fetchTopicOffsets(this.options.topic);

    let timestampOffsets: Map<number, string> | undefined;
    if (this.options.position.type === "timestamp") {
      const byTs = await this.admin.fetchTopicOffsetsByTimestamp(
        this.options.topic,
        this.options.position.timestamp
      );
      timestampOffsets = new Map(byTs.map((o) => [o.partition, o.offset]));
    }

    return topicOffsets.map((po) => {
      const isTarget = targetPartition == null || po.partition === targetPartition;
      const offset = isTarget
        ? this.resolveOffset(po, timestampOffsets)
        : po.high; // skip backlog on non-selected partitions
      return { partition: po.partition, offset };
    });
  }

  /** Resolves the start offset for one partition based on the position mode. */
  private resolveOffset(
    po: { partition: number; low: string; high: string },
    timestampOffsets: Map<number, string> | undefined
  ): string {
    const position = this.options.position;
    switch (position.type) {
      case "earliest":
        return po.low;
      case "latest":
        return po.high;
      case "offset": {
        const low = Number(po.low);
        const high = Number(po.high);
        const desired = Number(position.offset);
        return String(Math.max(low, Math.min(high, desired)));
      }
      case "timestamp":
        // fetchTopicOffsetsByTimestamp omits partitions with no match → high.
        return timestampOffsets?.get(po.partition) ?? po.high;
      case "tail":
        return String(Math.max(Number(po.low), Number(po.high) - position.count));
      case "offsets":
        return position.offsets[po.partition] ?? po.high;
    }
  }

  private flush(): void {
    if (this.buffer.length === 0) {
      return;
    }
    const batch = this.buffer;
    this.buffer = [];
    this.callbacks.onBatch(batch);
    this.callbacks.onStatus({ state: "running", received: this.received });
  }

  /** Stops the session and releases the consumer. Idempotent. */
  async stop(): Promise<void> {
    if (this.stopped) {
      return;
    }
    this.stopped = true;
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = undefined;
    }
    this.flush();
    if (this.consumer) {
      try {
        await this.consumer.disconnect();
      } catch {
        // best effort
      }
    }
    // Clean up the ephemeral group so it does not linger.
    try {
      await this.admin.deleteGroups([this.groupId]);
    } catch {
      // group may already be gone or still marked non-empty; ignore
    }
    this.callbacks.onStatus({ state: "stopped", received: this.received });
  }
}

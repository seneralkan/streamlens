import type { ClusterManager } from "./kafka/clusterManager";
import { l10n } from "vscode";
import type { ProduceOptions } from "../shared/message";
import type { SchemaRegistryController } from "./schemaRegistryController";
import {
  MessageProducerSession,
  type ProducerSessionCallbacks,
} from "./kafka/messageProducer";

/**
 * Coordinates the (single) producer session. Starting a new produce action
 * stops any previous one (relevant for the auto loop).
 */
export class MessageProducerController {
  private session: MessageProducerSession | undefined;

  constructor(
    private readonly manager: ClusterManager,
    private readonly schemas?: SchemaRegistryController
  ) {}

  /** Starts a produce action, replacing any existing session. */
  async produce(
    options: ProduceOptions,
    callbacks: ProducerSessionCallbacks
  ): Promise<void> {
    await this.stop();

    const kafka = this.manager.getKafka(options.clusterId);
    if (!kafka) {
      throw new Error(l10n.t("Cluster is not connected. Connect first."));
    }

    const resolver = this.schemas
      ? async (subject: string) => {
          const info = await this.schemas!.schemaForSubject(
            options.clusterId,
            subject
          );
          return info
            ? { id: info.id, schema: info.schema, schemaType: info.schemaType }
            : undefined;
        }
      : undefined;

    const session = new MessageProducerSession(
      kafka,
      options,
      callbacks,
      resolver
    );
    this.session = session;
    try {
      await session.start();
    } catch (err) {
      if (this.session === session) {
        this.session = undefined;
      }
      throw err;
    }

    // Manual sessions complete synchronously; drop the reference (only if it is
    // still ours — a concurrent stop()/produce() may have replaced it). If the
    // session was orphaned by a stop() during startup, ensure it is stopped.
    if (this.session === session) {
      if (options.mode === "manual") {
        this.session = undefined;
      }
    } else {
      await session.stop();
    }
  }

  /** Stops the active session (auto loop), if any. */
  async stop(): Promise<void> {
    if (this.session) {
      const session = this.session;
      this.session = undefined;
      await session.stop();
    }
  }
}

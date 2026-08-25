import type { ClusterManager } from "./kafka/clusterManager";
import type { ProduceOptions } from "../shared/message";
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

  constructor(private readonly manager: ClusterManager) {}

  /** Starts a produce action, replacing any existing session. */
  async produce(
    options: ProduceOptions,
    callbacks: ProducerSessionCallbacks
  ): Promise<void> {
    await this.stop();

    const kafka = this.manager.getKafka(options.clusterId);
    if (!kafka) {
      throw new Error("Cluster bağlı değil. Önce bağlanın.");
    }

    this.session = new MessageProducerSession(kafka, options, callbacks);
    await this.session.start();

    // Manual sessions complete synchronously; drop the reference.
    if (options.mode === "manual") {
      this.session = undefined;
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

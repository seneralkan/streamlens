import type { ClusterManager } from "./kafka/clusterManager";
import type { ConsumeOptions } from "../shared/message";
import {
  MessageConsumerSession,
  type ConsumerSessionCallbacks,
} from "./kafka/messageConsumer";

/**
 * Coordinates the (single) live consume session. Starting a new session stops
 * any previous one. The controller resolves the connected Kafka/admin clients
 * from the ClusterManager.
 */
export class MessageConsumerController {
  private session: MessageConsumerSession | undefined;

  constructor(private readonly manager: ClusterManager) {}

  /** Starts a consume session, replacing any existing one. */
  async start(
    options: ConsumeOptions,
    callbacks: ConsumerSessionCallbacks
  ): Promise<void> {
    await this.stop();

    const kafka = this.manager.getKafka(options.clusterId);
    const admin = this.manager.getAdmin(options.clusterId);
    if (!kafka || !admin) {
      throw new Error("Cluster bağlı değil. Önce bağlanın.");
    }

    this.session = new MessageConsumerSession(
      kafka,
      admin,
      options,
      callbacks
    );
    await this.session.start();
  }

  /** Stops the active session, if any. */
  async stop(): Promise<void> {
    if (this.session) {
      const session = this.session;
      this.session = undefined;
      await session.stop();
    }
  }

  get isRunning(): boolean {
    return this.session !== undefined;
  }
}

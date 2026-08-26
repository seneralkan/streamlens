import type { ClusterManager } from "./kafka/clusterManager";
import { l10n } from "vscode";
import type { ConsumeOptions } from "../shared/message";
import type { SchemaRegistryController } from "./schemaRegistryController";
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

  constructor(
    private readonly manager: ClusterManager,
    private readonly schemas?: SchemaRegistryController
  ) {}

  /** Starts a consume session, replacing any existing one. */
  async start(
    options: ConsumeOptions,
    callbacks: ConsumerSessionCallbacks
  ): Promise<void> {
    await this.stop();

    const kafka = this.manager.getKafka(options.clusterId);
    const admin = this.manager.getAdmin(options.clusterId);
    if (!kafka || !admin) {
      throw new Error(l10n.t("Cluster is not connected. Connect first."));
    }

    const resolver = this.schemas
      ? async (id: number) => {
          const info = await this.schemas!.schemaById(options.clusterId, id);
          return info
            ? { schema: info.schema, schemaType: info.schemaType }
            : undefined;
        }
      : undefined;

    const session = new MessageConsumerSession(
      kafka,
      admin,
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
    // If stop() ran during async startup, this session was orphaned — make sure
    // it is actually torn down so it does not keep streaming.
    if (this.session !== session) {
      await session.stop();
    }
  }

  /** Stops the active session, if any. */
  async stop(): Promise<void> {
    const session = this.session;
    this.session = undefined;
    if (session) {
      await session.stop();
    }
  }

  get isRunning(): boolean {
    return this.session !== undefined;
  }
}

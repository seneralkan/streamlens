import * as vscode from "vscode";
import type { Admin, Kafka } from "kafkajs";
import type { ClusterConnection, ClusterSecrets } from "../../shared/connection";
import type {
  BrokerInfo,
  ClusterOverview,
  ConnectionStatus,
} from "../../shared/cluster";
import { createKafkaClient } from "./kafkaClientFactory";
import { describeClusterMetadata } from "./metadataService";

interface ManagedCluster {
  kafka: Kafka;
  admin: Admin;
  status: ConnectionStatus;
  connectedSince?: Date;
  overview?: ClusterOverview;
  error?: string;
}

/**
 * Owns the live KafkaJS clients. A single admin client is kept per cluster and
 * reused across features. Status transitions are broadcast so the tree view and
 * webview panels can react. This is the single source of truth for runtime
 * connection state.
 */
export class ClusterManager {
  private readonly clusters = new Map<string, ManagedCluster>();

  private readonly _onDidChangeStatus = new vscode.EventEmitter<string>();
  /** Fires with the cluster id whenever its connection status changes. */
  readonly onDidChangeStatus = this._onDidChangeStatus.event;

  getStatus(clusterId: string): ConnectionStatus {
    return this.clusters.get(clusterId)?.status ?? "disconnected";
  }

  /** Returns the connected admin client, or undefined when not connected. */
  getAdmin(clusterId: string): Admin | undefined {
    const managed = this.clusters.get(clusterId);
    return managed?.status === "connected" ? managed.admin : undefined;
  }

  /** Returns the underlying Kafka client, or undefined when not connected. */
  getKafka(clusterId: string): Kafka | undefined {
    const managed = this.clusters.get(clusterId);
    return managed?.status === "connected" ? managed.kafka : undefined;
  }

  /** Last computed overview, if the cluster has been described. */
  getOverview(clusterId: string): ClusterOverview | undefined {
    return this.clusters.get(clusterId)?.overview;
  }

  private setStatus(
    clusterId: string,
    status: ConnectionStatus,
    error?: string
  ): void {
    const managed = this.clusters.get(clusterId);
    if (managed) {
      managed.status = status;
      managed.error = error;
    }
    this._onDidChangeStatus.fire(clusterId);
  }

  /**
   * Connects (or reconnects) to a cluster and verifies reachability by
   * describing it. Throws with a user-facing message on failure.
   */
  async connect(
    connection: ClusterConnection,
    secrets: ClusterSecrets | undefined
  ): Promise<ClusterOverview> {
    await this.disconnect(connection.id);

    const kafka = createKafkaClient(connection, secrets);
    const admin = kafka.admin();
    this.clusters.set(connection.id, { kafka, admin, status: "connecting" });
    this._onDidChangeStatus.fire(connection.id);

    try {
      await admin.connect();
      const overview = await this.describeInternal(connection, kafka, admin);
      const managed = this.clusters.get(connection.id);
      if (managed) {
        managed.connectedSince = new Date();
        managed.overview = overview;
      }
      this.setStatus(connection.id, "connected");
      return { ...overview, status: "connected" };
    } catch (err) {
      const message = toErrorMessage(err);
      try {
        await admin.disconnect();
      } catch {
        // ignore disconnect failures during error cleanup
      }
      this.setStatus(connection.id, "error", message);
      throw new Error(message, { cause: err });
    }
  }

  async disconnect(clusterId: string): Promise<void> {
    const managed = this.clusters.get(clusterId);
    if (!managed) {
      return;
    }
    try {
      await managed.admin.disconnect();
    } catch {
      // best effort — the socket may already be gone
    }
    this.clusters.delete(clusterId);
    this.setStatus(clusterId, "disconnected");
  }

  /** Refreshes and returns the overview for a currently connected cluster. */
  async describe(connection: ClusterConnection): Promise<ClusterOverview> {
    const managed = this.clusters.get(connection.id);
    if (!managed || managed.status !== "connected") {
      throw new Error(vscode.l10n.t("Cluster is not connected."));
    }
    const overview = await this.describeInternal(
      connection,
      managed.kafka,
      managed.admin
    );
    managed.overview = overview;
    return overview;
  }

  private async describeInternal(
    connection: ClusterConnection,
    kafka: Kafka,
    admin: Admin
  ): Promise<ClusterOverview> {
    const [cluster, metadata] = await Promise.all([
      admin.describeCluster(),
      // Best effort: without it we fall back to the Metadata API controller.
      describeClusterMetadata(kafka, connection.id).catch(() => undefined),
    ]);
    // On KRaft the Metadata API reports a random broker as controller; the
    // real one is the quorum leader, flagged only if it is also a broker.
    const controllerId = metadata
      ? metadata.controllerId
      : cluster.controller ?? undefined;
    const brokers: BrokerInfo[] = cluster.brokers
      .map((b) => ({
        nodeId: b.nodeId,
        host: b.host,
        port: b.port,
        isController: b.nodeId === controllerId,
      }))
      .sort((a, b) => a.nodeId - b.nodeId);

    const managed = this.clusters.get(connection.id);
    return {
      id: connection.id,
      name: connection.name,
      status: managed?.status ?? "connected",
      securityProtocol: connection.securityProtocol,
      brokers,
      clusterId: cluster.clusterId,
      controllerId,
      mode: metadata?.mode,
      connectedSince: managed?.connectedSince?.toISOString(),
    };
  }

  /** Disconnects every managed cluster. Called on extension deactivate. */
  async dispose(): Promise<void> {
    const ids = [...this.clusters.keys()];
    await Promise.all(ids.map((id) => this.disconnect(id)));
    this._onDidChangeStatus.dispose();
  }
}

function toErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }
  return String(err);
}

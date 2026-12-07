import { randomUUID } from "crypto";
import { l10n } from "vscode";
import type { ConnectionStore } from "./connections/connectionStore";
import type { ClusterManager } from "./kafka/clusterManager";
import type {
  ClusterConnection,
  ClusterSecrets,
} from "../shared/connection";
import type {
  ClusterFormData,
  ClusterOverview,
  ConnectionResult,
} from "../shared/cluster";
import { createKafkaClient } from "./kafka/kafkaClientFactory";

/** Splits form data into persisted connection metadata and secret material. */
function splitForm(form: ClusterFormData): {
  connection: ClusterConnection;
  secrets: ClusterSecrets;
} {
  const connection: ClusterConnection = {
    id: form.id ?? randomUUID(),
    name: form.name.trim(),
    brokers: form.brokers
      .split(",")
      .map((b) => b.trim())
      .filter(Boolean),
    securityProtocol: form.securityProtocol,
    saslMechanism: form.saslMechanism,
    saslUsername: form.saslUsername?.trim() || undefined,
    sslRejectUnauthorized: form.sslRejectUnauthorized,
    schemaRegistryUrl: form.schemaRegistryUrl?.trim() || undefined,
    environment: form.environment || undefined,
    agentAccess: form.agentAccess || undefined,
  };

  const secrets: ClusterSecrets = {
    saslPassword: form.saslPassword || undefined,
    sslCa: form.sslCa || undefined,
    sslCert: form.sslCert || undefined,
    sslKey: form.sslKey || undefined,
  };

  return { connection, secrets };
}

/**
 * High-level cluster operations shared by tree-view commands and the webview
 * panel. Keeps store persistence and live connection management in one place.
 */
export class ClusterController {
  constructor(
    private readonly store: ConnectionStore,
    private readonly manager: ClusterManager
  ) {}

  list(): ClusterConnection[] {
    return this.store.list();
  }

  /** Rebuilds form data (minus secrets) for the edit screen. */
  async toFormData(clusterId: string): Promise<ClusterFormData | undefined> {
    const connection = this.store.get(clusterId);
    if (!connection) {
      return undefined;
    }
    return {
      id: connection.id,
      name: connection.name,
      brokers: connection.brokers.join(", "),
      securityProtocol: connection.securityProtocol,
      saslMechanism: connection.saslMechanism,
      saslUsername: connection.saslUsername,
      sslRejectUnauthorized: connection.sslRejectUnauthorized,
      schemaRegistryUrl: connection.schemaRegistryUrl,
      environment: connection.environment,
      agentAccess: connection.agentAccess,
    };
  }

  /** Validates form data, returning a user-facing error or undefined. */
  validate(form: ClusterFormData): string | undefined {
    if (!form.name.trim()) {
      return l10n.t("Cluster name is required.");
    }
    const brokers = form.brokers
      .split(",")
      .map((b) => b.trim())
      .filter(Boolean);
    if (brokers.length === 0) {
      return l10n.t("At least one broker address is required.");
    }
    const usesSasl =
      form.securityProtocol === "SASL_PLAINTEXT" ||
      form.securityProtocol === "SASL_SSL";
    if (usesSasl && !form.saslMechanism) {
      return l10n.t("Select a mechanism for the SASL protocol.");
    }
    if (usesSasl && !form.saslUsername?.trim()) {
      return l10n.t("SASL username is required.");
    }
    return undefined;
  }

  /** Persists a cluster from form data. Returns the stored connection. */
  async save(form: ClusterFormData): Promise<ClusterConnection> {
    const { connection, secrets } = splitForm(form);
    // Preserve existing secrets when the user leaves secret fields blank.
    const existing = form.id
      ? await this.store.getSecrets(form.id)
      : undefined;
    const merged: ClusterSecrets = {
      saslPassword: secrets.saslPassword ?? existing?.saslPassword,
      sslCa: secrets.sslCa ?? existing?.sslCa,
      sslCert: secrets.sslCert ?? existing?.sslCert,
      sslKey: secrets.sslKey ?? existing?.sslKey,
      schemaRegistryAuth: existing?.schemaRegistryAuth,
    };
    await this.store.upsert(connection, merged);
    return connection;
  }

  /**
   * Tests connectivity for form data without persisting anything. Uses a
   * throwaway client so no runtime state is affected.
   */
  async test(form: ClusterFormData): Promise<ConnectionResult> {
    const invalid = this.validate(form);
    if (invalid) {
      return { ok: false, message: invalid };
    }
    const { connection, secrets } = splitForm(form);
    // When editing with blank secrets, fall back to stored secrets.
    const effectiveSecrets =
      form.id && !secrets.saslPassword && !secrets.sslKey
        ? await this.store.getSecrets(form.id)
        : secrets;
    const kafka = createKafkaClient(connection, effectiveSecrets);
    const admin = kafka.admin();
    try {
      await admin.connect();
      const cluster = await admin.describeCluster();
      return {
        ok: true,
        message: l10n.t(
          "Connection successful — {0} brokers, cluster id: {1}",
          cluster.brokers.length,
          cluster.clusterId
        ),
      };
    } catch (err) {
      return { ok: false, message: toMessage(err) };
    } finally {
      try {
        await admin.disconnect();
      } catch {
        // ignore
      }
    }
  }

  /** Connects to a stored cluster and returns its overview. */
  async connect(clusterId: string): Promise<ClusterOverview> {
    const connection = this.store.get(clusterId);
    if (!connection) {
      throw new Error(l10n.t("Cluster not found."));
    }
    const secrets = await this.store.getSecrets(clusterId);
    return this.manager.connect(connection, secrets);
  }

  async disconnect(clusterId: string): Promise<void> {
    await this.manager.disconnect(clusterId);
  }

  async delete(clusterId: string): Promise<void> {
    await this.manager.disconnect(clusterId);
    await this.store.remove(clusterId);
  }

  /**
   * Returns the current overview for a cluster, connecting on demand if it is
   * not yet connected. If a connection is already in progress, returns a
   * lightweight snapshot instead of starting a second connect.
   */
  async getOverview(clusterId: string): Promise<ClusterOverview> {
    const connection = this.store.get(clusterId);
    if (!connection) {
      throw new Error(l10n.t("Cluster not found."));
    }
    const status = this.manager.getStatus(clusterId);
    if (status === "connected") {
      return this.manager.describe(connection);
    }
    if (status === "connecting") {
      return this.getOverviewSnapshot(clusterId);
    }
    return this.connect(clusterId);
  }

  /**
   * Builds an overview from the manager's current in-memory state without
   * touching the network. Used to reflect live status transitions.
   */
  getOverviewSnapshot(clusterId: string): ClusterOverview {
    const connection = this.store.get(clusterId);
    const status = this.manager.getStatus(clusterId);
    const cached = this.manager.getOverview(clusterId);
    if (cached) {
      return { ...cached, status };
    }
    return {
      id: clusterId,
      name: connection?.name ?? clusterId,
      status,
      securityProtocol: connection?.securityProtocol ?? "PLAINTEXT",
      brokers: [],
    };
  }
}

function toMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

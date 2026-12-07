import * as vscode from "vscode";
import type { ClusterManager } from "./kafka/clusterManager";
import type { BrokerDetail, ClusterMetadata } from "../shared/cluster";
import type { AclList } from "../shared/acl";
import { getBrokerConfigs } from "./kafka/brokerService";
import { describeClusterAcls } from "./kafka/aclService";
import { describeClusterMetadata } from "./kafka/metadataService";

/**
 * Read-only cluster administration views: per-broker configuration and the
 * cluster's ACL bindings. Resolves the connected admin client from the
 * ClusterManager; failures are returned in the payload, never thrown, so the
 * webview always has something to render.
 */
export class BrokerController {
  constructor(private readonly manager: ClusterManager) {}

  private notConnected(): string {
    return vscode.l10n.t("Cluster is not connected. Connect first.");
  }

  async detail(clusterId: string, brokerId: number): Promise<BrokerDetail> {
    const broker = this.manager
      .getOverview(clusterId)
      ?.brokers.find((b) => b.nodeId === brokerId);
    const base: BrokerDetail = {
      clusterId,
      nodeId: brokerId,
      host: broker?.host,
      port: broker?.port,
      isController: broker?.isController ?? false,
      configs: [],
    };
    const admin = this.manager.getAdmin(clusterId);
    if (!admin) {
      return { ...base, error: this.notConnected() };
    }
    try {
      return { ...base, configs: await getBrokerConfigs(admin, brokerId) };
    } catch (err) {
      return { ...base, error: toMessage(err) };
    }
  }

  async acls(clusterId: string): Promise<AclList> {
    const admin = this.manager.getAdmin(clusterId);
    if (!admin) {
      return {
        clusterId,
        status: "error",
        bindings: [],
        error: this.notConnected(),
      };
    }
    return describeClusterAcls(admin, clusterId);
  }

  async metadata(clusterId: string): Promise<ClusterMetadata> {
    const kafka = this.manager.getKafka(clusterId);
    try {
      if (!kafka) {
        throw new Error(this.notConnected());
      }
      return await describeClusterMetadata(kafka, clusterId);
    } catch (err) {
      return {
        clusterId,
        mode: "unknown",
        evidence: [],
        features: [],
        quorumStatus: "error",
        error: toMessage(err),
        fetchedAt: new Date().toISOString(),
      };
    }
  }
}

function toMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

import * as vscode from "vscode";
import type { Admin } from "kafkajs";
import type { ClusterManager } from "./kafka/clusterManager";
import type {
  CreateTopicRequest,
  TopicActionResult,
  TopicConfigChange,
  TopicDetail,
  TopicSummary,
} from "../shared/topic";
import {
  createTopic,
  deleteTopic,
  getTopicDetail,
  listTopics,
  updateTopicConfigs,
} from "./kafka/topicService";

/**
 * High-level topic operations shared by the tree view and the webview panel.
 * Resolves the connected admin client from the ClusterManager and translates
 * failures into user-facing results.
 */
export class TopicController {
  constructor(private readonly manager: ClusterManager) {}

  private requireAdmin(clusterId: string): Admin {
    const admin = this.manager.getAdmin(clusterId);
    if (!admin) {
      throw new Error(
        vscode.l10n.t("Cluster is not connected. Connect first.")
      );
    }
    return admin;
  }

  private get showInternal(): boolean {
    return vscode.workspace
      .getConfiguration("streamlens")
      .get<boolean>("showInternalTopics", false);
  }

  /** Lists topics for a connected cluster, honouring the internal setting. */
  async list(clusterId: string): Promise<TopicSummary[]> {
    const admin = this.requireAdmin(clusterId);
    return listTopics(admin, this.showInternal);
  }

  async detail(clusterId: string, topic: string): Promise<TopicDetail> {
    const admin = this.requireAdmin(clusterId);
    return getTopicDetail(admin, clusterId, topic);
  }

  async create(req: CreateTopicRequest): Promise<TopicActionResult> {
    try {
      const admin = this.requireAdmin(req.clusterId);
      const created = await createTopic(admin, req);
      if (!created) {
        return {
          ok: false,
          message: vscode.l10n.t('Topic "{0}" already exists.', req.name),
        };
      }
      return {
        ok: true,
        message: vscode.l10n.t("Topic created: {0}", req.name),
        topic: req.name,
      };
    } catch (err) {
      return { ok: false, message: toMessage(err) };
    }
  }

  async delete(clusterId: string, topic: string): Promise<TopicActionResult> {
    try {
      const admin = this.requireAdmin(clusterId);
      await deleteTopic(admin, topic);
      return { ok: true, message: vscode.l10n.t("Topic deleted: {0}", topic) };
    } catch (err) {
      return { ok: false, message: toMessage(err) };
    }
  }

  async updateConfig(
    clusterId: string,
    topic: string,
    changes: TopicConfigChange[]
  ): Promise<TopicActionResult> {
    try {
      const admin = this.requireAdmin(clusterId);
      await updateTopicConfigs(admin, topic, changes);
      return {
        ok: true,
        message: vscode.l10n.t("{0} configs updated.", changes.length),
        topic,
      };
    } catch (err) {
      return { ok: false, message: toMessage(err) };
    }
  }
}

function toMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

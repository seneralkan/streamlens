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
      throw new Error("Cluster bağlı değil. Önce bağlanın.");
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
          message: `"${req.name}" zaten mevcut.`,
        };
      }
      return {
        ok: true,
        message: `Topic oluşturuldu: ${req.name}`,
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
      return { ok: true, message: `Topic silindi: ${topic}` };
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
        message: `${changes.length} config güncellendi.`,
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

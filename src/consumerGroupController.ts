import type { Admin } from "kafkajs";
import { l10n } from "vscode";
import type { ClusterManager } from "./kafka/clusterManager";
import type {
  ConsumerGroupDetail,
  ConsumerGroupSummary,
  GroupActionResult,
  OffsetResetPreview,
  OffsetResetRequest,
} from "../shared/consumerGroup";
import {
  applyOffsetReset,
  deleteConsumerGroup,
  getConsumerGroupDetail,
  listConsumerGroups,
  offsetResetBlockReason,
  previewOffsetReset,
  verifyOffsetReset,
} from "./kafka/consumerGroupService";

/**
 * High-level consumer group operations shared by the tree view and the webview
 * panel. Resolves the connected admin client and translates failures into
 * user-facing results.
 */
export class ConsumerGroupController {
  constructor(private readonly manager: ClusterManager) {}

  private requireAdmin(clusterId: string): Admin {
    const admin = this.manager.getAdmin(clusterId);
    if (!admin) {
      throw new Error(l10n.t("Cluster is not connected. Connect first."));
    }
    return admin;
  }

  async list(clusterId: string): Promise<ConsumerGroupSummary[]> {
    const admin = this.requireAdmin(clusterId);
    return listConsumerGroups(admin);
  }

  async detail(
    clusterId: string,
    groupId: string
  ): Promise<ConsumerGroupDetail> {
    const admin = this.requireAdmin(clusterId);
    return getConsumerGroupDetail(admin, clusterId, groupId);
  }

  async previewReset(req: OffsetResetRequest): Promise<OffsetResetPreview> {
    const admin = this.requireAdmin(req.clusterId);
    const detail = await getConsumerGroupDetail(admin, req.clusterId, req.groupId);
    return previewOffsetReset(admin, req, detail);
  }

  async applyReset(req: OffsetResetRequest): Promise<GroupActionResult> {
    try {
      const admin = this.requireAdmin(req.clusterId);
      const detail = await getConsumerGroupDetail(
        admin,
        req.clusterId,
        req.groupId
      );
      const blocked = offsetResetBlockReason(detail);
      if (blocked) {
        return { ok: false, message: blocked, groupId: req.groupId };
      }
      const targets = await applyOffsetReset(admin, req);
      const drifted = await verifyOffsetReset(
        admin,
        req.groupId,
        req.topic,
        targets
      );
      if (drifted.length > 0) {
        // The commit was accepted but the offsets no longer match the target —
        // a live consumer re-committed its own position. Surface this instead
        // of a misleading success so the user knows to stop the consumer.
        return {
          ok: false,
          message: l10n.t(
            "Reset was applied but {0} of {1} partitions already moved again (partitions: {2}). A live consumer is committing offsets for this group — stop it, then reset.",
            drifted.length,
            targets.length,
            drifted.join(", ")
          ),
          groupId: req.groupId,
        };
      }
      return {
        ok: true,
        message: l10n.t(
          "{0} partitions reset for {1} ({2}).",
          targets.length,
          req.topic,
          req.mode
        ),
        groupId: req.groupId,
      };
    } catch (err) {
      return { ok: false, message: toMessage(err), groupId: req.groupId };
    }
  }

  async delete(clusterId: string, groupId: string): Promise<GroupActionResult> {
    try {
      const admin = this.requireAdmin(clusterId);
      await deleteConsumerGroup(admin, groupId);
      return {
        ok: true,
        message: l10n.t("Consumer group deleted: {0}", groupId),
      };
    } catch (err) {
      return { ok: false, message: toMessage(err) };
    }
  }
}

function toMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

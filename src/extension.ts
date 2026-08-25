import * as vscode from "vscode";
import { ConnectionStore } from "./connections/connectionStore";
import { ClusterManager } from "./kafka/clusterManager";
import { ClusterController } from "./clusterController";
import { TopicController } from "./topicController";
import { ConsumerGroupController } from "./consumerGroupController";
import { MessageConsumerController } from "./messageConsumerController";
import { MessageProducerController } from "./messageProducerController";
import {
  ClustersTreeProvider,
  ClusterTreeItem,
  CategoryTreeItem,
  TopicTreeItem,
  ConsumerGroupTreeItem,
} from "./views/clustersTreeProvider";
import { StreamLensPanel } from "./panels/streamLensPanel";
import type { ClusterConnection } from "../shared/connection";

let manager: ClusterManager | undefined;
let messageConsumer: MessageConsumerController | undefined;
let messageProducer: MessageProducerController | undefined;

export function activate(context: vscode.ExtensionContext): void {
  const store = new ConnectionStore(context);
  manager = new ClusterManager();
  const controller = new ClusterController(store, manager);
  const topics = new TopicController(manager);
  const groups = new ConsumerGroupController(manager);
  messageConsumer = new MessageConsumerController(manager);
  messageProducer = new MessageProducerController(manager);
  const consumer = messageConsumer;
  const producer = messageProducer;
  const clustersProvider = new ClustersTreeProvider(
    store,
    manager,
    topics,
    groups
  );

  const openPanel = () =>
    StreamLensPanel.show(
      context,
      controller,
      manager!,
      topics,
      groups,
      consumer,
      producer
    );

  /** Resolves a cluster from a tree item arg or an interactive picker. */
  const resolveCluster = async (
    arg: unknown
  ): Promise<ClusterConnection | undefined> => {
    if (arg instanceof ClusterTreeItem) {
      return arg.connection;
    }
    const clusters = store.list();
    if (clusters.length === 0) {
      void vscode.window.showInformationMessage(
        "Henüz bir cluster tanımlanmadı."
      );
      return undefined;
    }
    const pick = await vscode.window.showQuickPick(
      clusters.map((c) => ({
        label: c.name,
        description: c.brokers.join(", "),
        c,
      })),
      { placeHolder: "Bir cluster seçin" }
    );
    return pick?.c;
  };

  /**
   * Resolves a connected cluster id from a tree item or an interactive picker
   * limited to connected clusters (topics require a live admin client).
   */
  const resolveConnectedClusterId = async (
    arg: unknown
  ): Promise<string | undefined> => {
    if (arg instanceof CategoryTreeItem) {
      return arg.clusterId;
    }
    if (arg instanceof ClusterTreeItem) {
      return arg.connection.id;
    }
    const connected = store
      .list()
      .filter((c) => manager!.getStatus(c.id) === "connected");
    if (connected.length === 0) {
      void vscode.window.showInformationMessage("Önce bir cluster'a bağlanın.");
      return undefined;
    }
    if (connected.length === 1) {
      return connected[0].id;
    }
    const pick = await vscode.window.showQuickPick(
      connected.map((c) => ({ label: c.name, id: c.id })),
      { placeHolder: "Bir cluster seçin" }
    );
    return pick?.id;
  };

  context.subscriptions.push(
    vscode.window.registerTreeDataProvider(
      "streamlens.clusters",
      clustersProvider
    ),
    vscode.commands.registerCommand("streamlens.showPanel", openPanel),
    vscode.commands.registerCommand("streamlens.refresh", () =>
      clustersProvider.refresh()
    ),
    vscode.commands.registerCommand("streamlens.addCluster", () => {
      openPanel().navigate({ view: "clusterForm", mode: "add" });
    }),
    vscode.commands.registerCommand(
      "streamlens.editCluster",
      async (arg: unknown) => {
        const cluster = await resolveCluster(arg);
        if (!cluster) {
          return;
        }
        const form = await controller.toFormData(cluster.id);
        if (form) {
          openPanel().navigate({ view: "clusterForm", mode: "edit", form });
        }
      }
    ),
    vscode.commands.registerCommand(
      "streamlens.deleteCluster",
      async (arg: unknown) => {
        const cluster = await resolveCluster(arg);
        if (!cluster) {
          return;
        }
        const confirm = await vscode.window.showWarningMessage(
          `"${cluster.name}" cluster'ını silmek istediğinize emin misiniz?`,
          { modal: true },
          "Sil"
        );
        if (confirm === "Sil") {
          await controller.delete(cluster.id);
          void vscode.window.showInformationMessage(
            `Cluster silindi: ${cluster.name}`
          );
        }
      }
    ),
    vscode.commands.registerCommand(
      "streamlens.connectCluster",
      async (arg: unknown) => {
        const cluster = await resolveCluster(arg);
        if (!cluster) {
          return;
        }
        await connectWithProgress(controller, cluster);
      }
    ),
    vscode.commands.registerCommand(
      "streamlens.disconnectCluster",
      async (arg: unknown) => {
        const cluster = await resolveCluster(arg);
        if (cluster) {
          await controller.disconnect(cluster.id);
        }
      }
    ),
    vscode.commands.registerCommand(
      "streamlens.showClusterOverview",
      async (arg: unknown) => {
        const cluster = await resolveCluster(arg);
        if (cluster) {
          openPanel().navigate({
            view: "clusterOverview",
            clusterId: cluster.id,
          });
        }
      }
    ),
    vscode.commands.registerCommand(
      "streamlens.openTopicDetail",
      (arg: unknown) => {
        if (arg instanceof TopicTreeItem) {
          openPanel().navigate({
            view: "topicDetail",
            clusterId: arg.clusterId,
            topic: arg.topic.name,
          });
        }
      }
    ),
    vscode.commands.registerCommand(
      "streamlens.consumeMessages",
      (arg: unknown) => {
        if (arg instanceof TopicTreeItem) {
          openPanel().navigate({
            view: "messageViewer",
            clusterId: arg.clusterId,
            topic: arg.topic.name,
          });
        }
      }
    ),
    vscode.commands.registerCommand(
      "streamlens.produceMessages",
      (arg: unknown) => {
        if (arg instanceof TopicTreeItem) {
          openPanel().navigate({
            view: "producer",
            clusterId: arg.clusterId,
            topic: arg.topic.name,
          });
        }
      }
    ),
    vscode.commands.registerCommand(
      "streamlens.createTopic",
      async (arg: unknown) => {
        const clusterId = await resolveConnectedClusterId(arg);
        if (clusterId) {
          openPanel().navigate({ view: "createTopic", clusterId });
        }
      }
    ),
    vscode.commands.registerCommand(
      "streamlens.deleteTopic",
      async (arg: unknown) => {
        if (!(arg instanceof TopicTreeItem)) {
          return;
        }
        const confirm = await vscode.window.showWarningMessage(
          `"${arg.topic.name}" topic'ini silmek istediğinize emin misiniz? Bu işlem geri alınamaz.`,
          { modal: true },
          "Sil"
        );
        if (confirm !== "Sil") {
          return;
        }
        const result = await topics.delete(arg.clusterId, arg.topic.name);
        if (result.ok) {
          void vscode.window.showInformationMessage(result.message);
          clustersProvider.refresh();
        } else {
          void vscode.window.showErrorMessage(result.message);
        }
      }
    ),
    vscode.commands.registerCommand(
      "streamlens.openGroupDetail",
      (arg: unknown) => {
        if (arg instanceof ConsumerGroupTreeItem) {
          openPanel().navigate({
            view: "consumerGroupDetail",
            clusterId: arg.clusterId,
            groupId: arg.group.groupId,
          });
        }
      }
    ),
    vscode.commands.registerCommand(
      "streamlens.deleteConsumerGroup",
      async (arg: unknown) => {
        if (!(arg instanceof ConsumerGroupTreeItem)) {
          return;
        }
        const confirm = await vscode.window.showWarningMessage(
          `"${arg.group.groupId}" consumer group'unu silmek istediğinize emin misiniz?`,
          { modal: true },
          "Sil"
        );
        if (confirm !== "Sil") {
          return;
        }
        const result = await groups.delete(arg.clusterId, arg.group.groupId);
        if (result.ok) {
          void vscode.window.showInformationMessage(result.message);
          clustersProvider.refresh();
        } else {
          void vscode.window.showErrorMessage(result.message);
        }
      }
    )
  );
}

/** Connects to a cluster with a progress notification and error surfacing. */
async function connectWithProgress(
  controller: ClusterController,
  cluster: ClusterConnection
): Promise<void> {
  await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: `"${cluster.name}" cluster'ına bağlanılıyor…`,
    },
    async () => {
      try {
        await controller.connect(cluster.id);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        void vscode.window.showErrorMessage(
          `Bağlantı başarısız (${cluster.name}): ${message}`
        );
      }
    }
  );
}

export async function deactivate(): Promise<void> {
  await messageConsumer?.stop();
  await messageProducer?.stop();
  await manager?.dispose();
}

import * as vscode from "vscode";
import { ConnectionStore } from "./connections/connectionStore";
import { ClusterManager } from "./kafka/clusterManager";
import { ClusterController } from "./clusterController";
import { TopicController } from "./topicController";
import { ConsumerGroupController } from "./consumerGroupController";
import { SchemaRegistryController } from "./schemaRegistryController";
import {
  ClustersTreeProvider,
  ClusterTreeItem,
  CategoryTreeItem,
  TopicTreeItem,
  ConsumerGroupTreeItem,
  SchemaRegistryTreeItem,
  SubjectTreeItem,
} from "./views/clustersTreeProvider";
import { PanelManager } from "./panels/streamLensPanel";
import { registerCompressionCodecs } from "./kafka/compressionCodecs";
import type { ClusterConnection } from "../shared/connection";

let manager: ClusterManager | undefined;
let panels: PanelManager | undefined;

export function activate(context: vscode.ExtensionContext): void {
  // Register pure-JS Snappy support once, before any produce/consume runs.
  registerCompressionCodecs();
  const store = new ConnectionStore(context);
  manager = new ClusterManager();
  const controller = new ClusterController(store, manager);
  const topics = new TopicController(manager);
  const groups = new ConsumerGroupController(manager);
  const schemas = new SchemaRegistryController(store);
  const clustersProvider = new ClustersTreeProvider(
    store,
    manager,
    topics,
    groups,
    schemas
  );

  panels = new PanelManager({
    context,
    controller,
    manager,
    topics,
    groups,
    schemas,
  });
  const panelManager = panels;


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
        vscode.l10n.t("No cluster defined yet.")
      );
      return undefined;
    }
    const pick = await vscode.window.showQuickPick(
      clusters.map((c) => ({
        label: c.name,
        description: c.brokers.join(", "),
        c,
      })),
      { placeHolder: vscode.l10n.t("Select a cluster") }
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
      void vscode.window.showInformationMessage(
        vscode.l10n.t("Connect to a cluster first.")
      );
      return undefined;
    }
    if (connected.length === 1) {
      return connected[0].id;
    }
    const pick = await vscode.window.showQuickPick(
      connected.map((c) => ({ label: c.name, id: c.id })),
      { placeHolder: vscode.l10n.t("Select a cluster") }
    );
    return pick?.id;
  };

  context.subscriptions.push(
    vscode.window.registerTreeDataProvider(
      "streamlens.clusters",
      clustersProvider
    ),
    vscode.commands.registerCommand("streamlens.showPanel", () =>
      panelManager.open({ view: "welcome" })
    ),
    vscode.commands.registerCommand("streamlens.refresh", () => {
      clustersProvider.refresh();
      panelManager.refreshAll();
    }),
    vscode.commands.registerCommand("streamlens.addCluster", () => {
      panelManager.open({ view: "clusterForm", mode: "add" });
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
          panelManager.open({ view: "clusterForm", mode: "edit", form });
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
        const deleteLabel = vscode.l10n.t("Delete");
        const confirm = await vscode.window.showWarningMessage(
          vscode.l10n.t(
            'Are you sure you want to delete cluster "{0}"?',
            cluster.name
          ),
          { modal: true },
          deleteLabel
        );
        if (confirm === deleteLabel) {
          panelManager.closeForCluster(cluster.id);
          await controller.delete(cluster.id);
          void vscode.window.showInformationMessage(
            vscode.l10n.t("Cluster deleted: {0}", cluster.name)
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
          panelManager.closeForCluster(cluster.id);
          await controller.disconnect(cluster.id);
        }
      }
    ),
    vscode.commands.registerCommand(
      "streamlens.showClusterOverview",
      async (arg: unknown) => {
        const cluster = await resolveCluster(arg);
        if (cluster) {
          panelManager.open({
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
          panelManager.open({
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
          panelManager.open({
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
          panelManager.open({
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
          panelManager.open({ view: "createTopic", clusterId });
        }
      }
    ),
    vscode.commands.registerCommand(
      "streamlens.deleteTopic",
      async (arg: unknown) => {
        if (!(arg instanceof TopicTreeItem)) {
          return;
        }
        const deleteLabel = vscode.l10n.t("Delete");
        const confirm = await vscode.window.showWarningMessage(
          vscode.l10n.t(
            'Are you sure you want to delete topic "{0}"? This action cannot be undone.',
            arg.topic.name
          ),
          { modal: true },
          deleteLabel
        );
        if (confirm !== deleteLabel) {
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
          panelManager.open({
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
        const deleteLabel = vscode.l10n.t("Delete");
        const confirm = await vscode.window.showWarningMessage(
          vscode.l10n.t(
            'Are you sure you want to delete consumer group "{0}"?',
            arg.group.groupId
          ),
          { modal: true },
          deleteLabel
        );
        if (confirm !== deleteLabel) {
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
    ),
    vscode.commands.registerCommand(
      "streamlens.openSchemaRegistry",
      (arg: unknown) => {
        if (arg instanceof SchemaRegistryTreeItem) {
          panelManager.open({
            view: "schemaRegistry",
            clusterId: arg.clusterId,
          });
        }
      }
    ),
    vscode.commands.registerCommand(
      "streamlens.createSchema",
      (arg: unknown) => {
        if (arg instanceof SchemaRegistryTreeItem) {
          panelManager.open({
            view: "schemaRegistry",
            clusterId: arg.clusterId,
            create: true,
          });
        }
      }
    ),
    vscode.commands.registerCommand(
      "streamlens.editSchema",
      (arg: unknown) => {
        if (arg instanceof SubjectTreeItem) {
          panelManager.open({
            view: "schemaRegistry",
            clusterId: arg.clusterId,
            editSubject: arg.subject.subject,
          });
        }
      }
    ),
    vscode.commands.registerCommand(
      "streamlens.deleteSchema",
      async (arg: unknown) => {
        if (!(arg instanceof SubjectTreeItem)) {
          return;
        }
        const deleteLabel = vscode.l10n.t("Delete");
        const confirm = await vscode.window.showWarningMessage(
          vscode.l10n.t(
            'Are you sure you want to delete schema subject "{0}"? This removes all its versions and cannot be undone.',
            arg.subject.subject
          ),
          { modal: true },
          deleteLabel
        );
        if (confirm !== deleteLabel) {
          return;
        }
        const result = await schemas.deleteSubject(
          arg.clusterId,
          arg.subject.subject
        );
        if (result.ok) {
          void vscode.window.showInformationMessage(
            vscode.l10n.t("Schema subject deleted: {0}", result.subject)
          );
          clustersProvider.refresh();
        } else {
          void vscode.window.showErrorMessage(result.error ?? "");
        }
      }
    ),
    // Inline "+" menus: one entry point per tree item that pops a QuickPick of
    // the same actions available in the right-click context menu.
    vscode.commands.registerCommand(
      "streamlens.topicActions",
      (arg: unknown) =>
        pickAction(arg, [
          {
            label: vscode.l10n.t("Create Consumer"),
            command: "streamlens.consumeMessages",
          },
          {
            label: vscode.l10n.t("Create Producer"),
            command: "streamlens.produceMessages",
          },
          {
            label: vscode.l10n.t("Delete Topic"),
            command: "streamlens.deleteTopic",
          },
        ])
    ),
    vscode.commands.registerCommand(
      "streamlens.groupActions",
      (arg: unknown) =>
        pickAction(arg, [
          {
            label: vscode.l10n.t("View Details"),
            command: "streamlens.openGroupDetail",
          },
          {
            label: vscode.l10n.t("Delete Consumer Group"),
            command: "streamlens.deleteConsumerGroup",
          },
        ])
    ),
    vscode.commands.registerCommand(
      "streamlens.subjectActions",
      (arg: unknown) =>
        pickAction(arg, [
          {
            label: vscode.l10n.t("Edit Schema"),
            command: "streamlens.editSchema",
          },
          {
            label: vscode.l10n.t("Delete Schema"),
            command: "streamlens.deleteSchema",
          },
        ])
    )
  );

  // Periodic auto-refresh: re-fetch the tree and open document panels so new
  // topics, groups and schemas surface without a manual refresh. Configurable
  // via `streamlens.autoRefreshSeconds` (0 disables). Default: 300s (5 min).
  let autoRefreshTimer: ReturnType<typeof setInterval> | undefined;
  const applyAutoRefresh = () => {
    if (autoRefreshTimer) {
      clearInterval(autoRefreshTimer);
      autoRefreshTimer = undefined;
    }
    const seconds = vscode.workspace
      .getConfiguration("streamlens")
      .get<number>("autoRefreshSeconds", 300);
    if (seconds > 0) {
      autoRefreshTimer = setInterval(() => {
        clustersProvider.refresh();
        panelManager.refreshAll();
      }, seconds * 1000);
    }
  };
  applyAutoRefresh();
  context.subscriptions.push(
    new vscode.Disposable(() => {
      if (autoRefreshTimer) {
        clearInterval(autoRefreshTimer);
      }
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("streamlens.autoRefreshSeconds")) {
        applyAutoRefresh();
      }
    })
  );
}

/**
 * Shows a QuickPick of actions for a tree item and runs the chosen command,
 * forwarding the item as its argument. Backs the inline "+" tree buttons.
 */
async function pickAction(
  arg: unknown,
  actions: { label: string; command: string }[]
): Promise<void> {
  const picked = await vscode.window.showQuickPick(
    actions.map((a) => a.label),
    { placeHolder: vscode.l10n.t("Select an action") }
  );
  if (!picked) {
    return;
  }
  const action = actions.find((a) => a.label === picked);
  if (action) {
    await vscode.commands.executeCommand(action.command, arg);
  }
}

/** Connects to a cluster with a progress notification and error surfacing. */
async function connectWithProgress(
  controller: ClusterController,
  cluster: ClusterConnection
): Promise<void> {
  await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: vscode.l10n.t('Connecting to cluster "{0}"…', cluster.name),
    },
    async () => {
      try {
        await controller.connect(cluster.id);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        void vscode.window.showErrorMessage(
          vscode.l10n.t("Connection failed ({0}): {1}", cluster.name, message)
        );
      }
    }
  );
}

export async function deactivate(): Promise<void> {
  panels?.dispose();
  await manager?.dispose();
}

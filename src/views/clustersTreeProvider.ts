import * as vscode from "vscode";
import type { ConnectionStore } from "../connections/connectionStore";
import type { ClusterManager } from "../kafka/clusterManager";
import type { TopicController } from "../topicController";
import type { ConsumerGroupController } from "../consumerGroupController";
import type { SchemaRegistryController } from "../schemaRegistryController";
import type { ClusterConnection } from "../../shared/connection";
import type {
  BrokerInfo,
  ClusterMode,
  ConnectionStatus,
} from "../../shared/cluster";
import type { TopicSummary } from "../../shared/topic";
import type { ConsumerGroupSummary } from "../../shared/consumerGroup";
import type { SubjectSummary } from "../../shared/schema";
import { SCHEMA_TYPE_LABEL } from "../../shared/schema";

type TreeNode =
  | ClusterTreeItem
  | CategoryTreeItem
  | BrokerTreeItem
  | TopicTreeItem
  | ConsumerGroupTreeItem
  | SchemaRegistryTreeItem
  | SubjectTreeItem
  | ClusterLinkTreeItem
  | HintTreeItem;

const STATUS_ICON: Record<
  ConnectionStatus,
  { icon: string; color?: string; label: string }
> = {
  connected: {
    icon: "server-environment",
    color: "charts.green",
    label: "Connected",
  },
  connecting: { icon: "loading~spin", label: "Connecting" },
  disconnected: { icon: "server", label: "Not connected" },
  error: { icon: "error", color: "charts.red", label: "Error" },
};

/** A configured cluster. Its collapsible state exposes category children. */
export class ClusterTreeItem extends vscode.TreeItem {
  constructor(
    public readonly connection: ClusterConnection,
    public readonly status: ConnectionStatus,
    mode?: ClusterMode
  ) {
    super(connection.name, vscode.TreeItemCollapsibleState.Collapsed);
    const meta = STATUS_ICON[status];
    this.id = connection.id;
    const statusLabel = vscode.l10n.t(meta.label);
    const brokers = connection.brokers.join(", ");
    this.description = connection.environment
      ? `${connection.environment} · ${brokers} · ${statusLabel}`
      : `${brokers} · ${statusLabel}`;
    this.contextValue =
      status === "connected"
        ? "streamlens.cluster.connected"
        : "streamlens.cluster.disconnected";
    this.iconPath = new vscode.ThemeIcon(
      meta.icon,
      meta.color ? new vscode.ThemeColor(meta.color) : undefined
    );
    this.tooltip = new vscode.MarkdownString(
      `**${connection.name}**\n\n` +
        `${vscode.l10n.t("Protocol")}: ${connection.securityProtocol}\n\n` +
        `${vscode.l10n.t("Status")}: ${statusLabel}` +
        (mode ? `\n\n${vscode.l10n.t("Mode")}: ${vscode.l10n.t(MODE_LABEL[mode])}` : "")
    );
  }
}

/** A grouping node under a connected cluster. */
export class CategoryTreeItem extends vscode.TreeItem {
  constructor(
    public readonly clusterId: string,
    public readonly kind: "topics" | "brokers" | "groups",
    label: string,
    icon: string,
    count?: number
  ) {
    super(label, vscode.TreeItemCollapsibleState.Collapsed);
    this.contextValue = `streamlens.category.${kind}`;
    this.iconPath = new vscode.ThemeIcon(icon);
    if (count != null) {
      this.description = String(count);
    }
  }
}

/** A broker under a connected cluster. */
export class BrokerTreeItem extends vscode.TreeItem {
  constructor(
    public readonly clusterId: string,
    public readonly broker: BrokerInfo
  ) {
    super(`Broker ${broker.nodeId}`, vscode.TreeItemCollapsibleState.None);
    this.description = `${broker.host}:${broker.port}${
      broker.isController ? " · controller" : ""
    }`;
    this.contextValue = "streamlens.broker";
    this.iconPath = new vscode.ThemeIcon(
      broker.isController ? "star-full" : "vm"
    );
    this.command = {
      command: "streamlens.openBrokerDetail",
      title: vscode.l10n.t("Broker Detail"),
      arguments: [this],
    };
  }
}

/** A cluster-wide screen (ACLs, metadata). Selecting it runs `command`. */
export class ClusterLinkTreeItem extends vscode.TreeItem {
  constructor(
    public readonly clusterId: string,
    label: string,
    icon: string,
    command: string
  ) {
    super(label, vscode.TreeItemCollapsibleState.None);
    this.contextValue = "streamlens.clusterLink";
    this.iconPath = new vscode.ThemeIcon(icon);
    this.command = { command, title: label, arguments: [this] };
  }
}

const MODE_LABEL: Record<ClusterMode, string> = {
  kraft: "KRaft",
  zookeeper: "ZooKeeper",
  unknown: "Unknown",
};

/** A topic under a connected cluster. Selecting it opens the detail panel. */
export class TopicTreeItem extends vscode.TreeItem {
  constructor(
    public readonly clusterId: string,
    public readonly topic: TopicSummary
  ) {
    super(topic.name, vscode.TreeItemCollapsibleState.None);
    this.description = `${topic.partitionCount} partition · RF ${topic.replicationFactor}`;
    this.contextValue = topic.isInternal
      ? "streamlens.topic.internal"
      : "streamlens.topic";
    this.iconPath = new vscode.ThemeIcon(
      topic.isInternal ? "lock" : "symbol-event"
    );
    this.tooltip = topic.name;
    this.command = {
      command: "streamlens.openTopicDetail",
      title: vscode.l10n.t("Topic Detail"),
      arguments: [this],
    };
  }
}

/** A consumer group under a connected cluster. Opens the detail panel. */
export class ConsumerGroupTreeItem extends vscode.TreeItem {
  constructor(
    public readonly clusterId: string,
    public readonly group: ConsumerGroupSummary
  ) {
    super(group.groupId, vscode.TreeItemCollapsibleState.None);
    const parts: string[] = [];
    if (group.state) {
      parts.push(group.state);
    }
    if (group.memberCount != null) {
      parts.push(vscode.l10n.t("{0} members", group.memberCount));
    }
    this.description = parts.join(" · ");
    this.contextValue = "streamlens.group";
    this.iconPath = new vscode.ThemeIcon(groupStateIcon(group.state));
    this.tooltip = group.groupId;
    this.command = {
      command: "streamlens.openGroupDetail",
      title: vscode.l10n.t("Consumer Group Detail"),
      arguments: [this],
    };
  }
}

/** Groups the registry's subjects under a connected cluster. */
export class SchemaRegistryTreeItem extends vscode.TreeItem {
  constructor(public readonly clusterId: string) {
    super(
      vscode.l10n.t("Schema Registry"),
      vscode.TreeItemCollapsibleState.Collapsed
    );
    this.contextValue = "streamlens.schemaRegistry";
    this.iconPath = new vscode.ThemeIcon("symbol-structure");
  }
}

/** A single registry subject. Selecting it opens the subject for editing. */
export class SubjectTreeItem extends vscode.TreeItem {
  constructor(
    public readonly clusterId: string,
    public readonly subject: SubjectSummary
  ) {
    super(subject.subject, vscode.TreeItemCollapsibleState.None);
    this.description = `${SCHEMA_TYPE_LABEL[subject.schemaType]} · v${subject.latestVersion}`;
    this.contextValue = "streamlens.subject";
    this.iconPath = new vscode.ThemeIcon("json");
    this.tooltip = subject.subject;
    this.command = {
      command: "streamlens.editSchema",
      title: vscode.l10n.t("Edit Schema"),
      arguments: [this],
    };
  }
}

/** An informational leaf, e.g. a prompt to connect or an error. */
export class HintTreeItem extends vscode.TreeItem {
  constructor(label: string, icon = "info", command?: vscode.Command) {
    super(label, vscode.TreeItemCollapsibleState.None);
    this.iconPath = new vscode.ThemeIcon(icon);
    this.command = command;
    this.contextValue = "streamlens.hint";
  }
}

/** Maps a consumer group state to a themed icon. */
function groupStateIcon(state?: ConsumerGroupSummary["state"]): string {
  switch (state) {
    case "Stable":
      return "pass";
    case "Empty":
      return "circle-outline";
    case "PreparingRebalance":
    case "CompletingRebalance":
      return "sync";
    case "Dead":
      return "error";
    default:
      return "organization";
  }
}
/**
 * Tree data provider for the Clusters view. Renders configured clusters with
 * live status; connected clusters expand into topic, consumer group and broker
 * categories. Topics and groups are loaded lazily when their category expands.
 */
export class ClustersTreeProvider implements vscode.TreeDataProvider<TreeNode> {
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<
    TreeNode | undefined
  >();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  constructor(
    private readonly store: ConnectionStore,
    private readonly manager: ClusterManager,
    private readonly topics: TopicController,
    private readonly groups: ConsumerGroupController,
    private readonly schemas: SchemaRegistryController
  ) {
    store.onDidChange(() => this.refresh());
    manager.onDidChangeStatus(() => this.refresh());
  }

  refresh(): void {
    this._onDidChangeTreeData.fire(undefined);
  }

  getTreeItem(element: TreeNode): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: TreeNode): Promise<TreeNode[]> {
    if (!element) {
      return this.store
        .list()
        .map(
          (c) =>
            new ClusterTreeItem(
              c,
              this.manager.getStatus(c.id),
              this.manager.getOverview(c.id)?.mode
            )
        );
    }

    if (element instanceof ClusterTreeItem) {
      return this.getClusterChildren(element);
    }

    if (element instanceof CategoryTreeItem) {
      if (element.kind === "topics") {
        return this.getTopicChildren(element.clusterId);
      }
      if (element.kind === "groups") {
        return this.getGroupChildren(element.clusterId);
      }
      return this.getBrokerChildren(element.clusterId);
    }

    if (element instanceof SchemaRegistryTreeItem) {
      return this.getSchemaChildren(element.clusterId);
    }

    return [];
  }

  private getClusterChildren(element: ClusterTreeItem): TreeNode[] {
    const status = this.manager.getStatus(element.connection.id);
    if (status !== "connected") {
      return [
        new HintTreeItem(vscode.l10n.t("Click to connect"), "plug", {
          command: "streamlens.connectCluster",
          title: vscode.l10n.t("Connect"),
          arguments: [element],
        }),
      ];
    }
    const overview = this.manager.getOverview(element.connection.id);
    const children: TreeNode[] = [
      new CategoryTreeItem(
        element.connection.id,
        "topics",
        vscode.l10n.t("Topics"),
        "list-tree"
      ),
      new CategoryTreeItem(
        element.connection.id,
        "groups",
        vscode.l10n.t("Consumer Groups"),
        "organization"
      ),
      new CategoryTreeItem(
        element.connection.id,
        "brokers",
        vscode.l10n.t("Brokers"),
        "server",
        overview?.brokers.length
      ),
      new ClusterLinkTreeItem(
        element.connection.id,
        vscode.l10n.t("ACLs"),
        "shield",
        "streamlens.openAcls"
      ),
      new ClusterLinkTreeItem(
        element.connection.id,
        vscode.l10n.t("Metadata"),
        "type-hierarchy",
        "streamlens.openClusterMetadata"
      ),
    ];
    // Schema Registry is only relevant when the cluster has one configured.
    if (element.connection.schemaRegistryUrl?.trim()) {
      children.push(new SchemaRegistryTreeItem(element.connection.id));
    }
    return children;
  }

  private getBrokerChildren(clusterId: string): TreeNode[] {
    const overview = this.manager.getOverview(clusterId);
    if (!overview || overview.brokers.length === 0) {
      return [new HintTreeItem(vscode.l10n.t("No brokers found"))];
    }
    return overview.brokers.map((b) => new BrokerTreeItem(clusterId, b));
  }

  private async getTopicChildren(clusterId: string): Promise<TreeNode[]> {
    try {
      const topics = await this.topics.list(clusterId);
      if (topics.length === 0) {
        return [new HintTreeItem(vscode.l10n.t("No topics found"), "info")];
      }
      return topics.map((t) => new TopicTreeItem(clusterId, t));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return [
        new HintTreeItem(
          vscode.l10n.t("Failed to load topics: {0}", message),
          "error"
        ),
      ];
    }
  }

  private async getGroupChildren(clusterId: string): Promise<TreeNode[]> {
    try {
      const groups = await this.groups.list(clusterId);
      if (groups.length === 0) {
        return [
          new HintTreeItem(vscode.l10n.t("No consumer groups found"), "info"),
        ];
      }
      return groups.map((g) => new ConsumerGroupTreeItem(clusterId, g));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return [
        new HintTreeItem(
          vscode.l10n.t("Failed to load consumer groups: {0}", message),
          "error"
        ),
      ];
    }
  }

  private async getSchemaChildren(clusterId: string): Promise<TreeNode[]> {
    try {
      const subjects = await this.schemas.listSubjects(clusterId);
      if (subjects.length === 0) {
        return [new HintTreeItem(vscode.l10n.t("No subjects found"), "info")];
      }
      return subjects.map((s) => new SubjectTreeItem(clusterId, s));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return [
        new HintTreeItem(
          vscode.l10n.t("Failed to load subjects: {0}", message),
          "error"
        ),
      ];
    }
  }
}

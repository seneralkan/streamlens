import * as vscode from "vscode";
import type {
  HostToWebviewMessage,
  WebviewRoute,
  WebviewToHostMessage,
} from "../../shared/messaging";
import type { ClusterController } from "../clusterController";
import type { ClusterManager } from "../kafka/clusterManager";
import type { TopicController } from "../topicController";
import type { ConsumerGroupController } from "../consumerGroupController";
import type { SchemaRegistryController } from "../schemaRegistryController";
import type { BrokerController } from "../brokerController";
import { MessageConsumerController } from "../messageConsumerController";
import { MessageProducerController } from "../messageProducerController";
import { ProducerPresetStore } from "../presets/producerPresetStore";
import { getWebviewHtml } from "./webviewHtml";

/** Shared, stateless dependencies handed to every panel. */
export interface PanelDeps {
  context: vscode.ExtensionContext;
  controller: ClusterController;
  manager: ClusterManager;
  topics: TopicController;
  groups: ConsumerGroupController;
  schemas: SchemaRegistryController;
  brokers: BrokerController;
}

/**
 * Derives a stable panel identity from a route. Lightweight navigation screens
 * share a single reusable "primary" panel, while long-lived operational
 * screens (topic, group, consumer, producer) each get their own editor tab so
 * they can run concurrently.
 */
function panelKeyFor(route: WebviewRoute): string {
  switch (route.view) {
    case "clusterOverview":
      return `overview:${route.clusterId}`;
    case "schemaRegistry":
      return `schema:${route.clusterId}`;
    case "acls":
      return `acls:${route.clusterId}`;
    case "clusterMetadata":
      return `metadata:${route.clusterId}`;
    case "brokerDetail":
      return `broker:${route.clusterId}:${route.brokerId}`;
    case "createTopic":
      return `createTopic:${route.clusterId}`;
    case "topicDetail":
      return `topic:${route.clusterId}:${route.topic}`;
    case "consumerGroupDetail":
      return `group:${route.clusterId}:${route.groupId}`;
    case "messageViewer":
      return `consumer:${route.clusterId}:${route.topic}`;
    case "producer":
      return `producer:${route.clusterId}:${route.topic}`;
    default:
      return "primary";
  }
}

/** Panel keys that are documents about a cluster rather than live sessions. */
function isOverviewKey(key: string): boolean {
  return key.startsWith("overview:");
}

/**
 * Human-readable editor tab title for a route. `clusterName` resolves a
 * cluster id to its display name for cluster-scoped screens.
 */
function panelTitleFor(
  route: WebviewRoute,
  clusterName: (clusterId: string) => string
): string {
  switch (route.view) {
    case "clusterOverview":
      return clusterName(route.clusterId);
    case "clusterForm":
      return route.mode === "edit"
        ? vscode.l10n.t("Edit Cluster")
        : vscode.l10n.t("New Cluster");
    case "createTopic":
      return vscode.l10n.t("New Topic · {0}", clusterName(route.clusterId));
    case "topicDetail":
      return vscode.l10n.t("Topic · {0}", route.topic);
    case "consumerGroupDetail":
      return vscode.l10n.t("Group · {0}", route.groupId);
    case "messageViewer":
      return vscode.l10n.t("Consume · {0}", route.topic);
    case "producer":
      return vscode.l10n.t("Produce · {0}", route.topic);
    case "schemaRegistry":
      return vscode.l10n.t("Schemas · {0}", clusterName(route.clusterId));
    case "acls":
      return vscode.l10n.t("ACLs · {0}", clusterName(route.clusterId));
    case "clusterMetadata":
      return vscode.l10n.t("Metadata · {0}", clusterName(route.clusterId));
    case "brokerDetail":
      return vscode.l10n.t(
        "Broker {0} · {1}",
        route.brokerId,
        clusterName(route.clusterId)
      );
    default:
      return "StreamLens";
  }
}

/** Codicon-derived tab icon (see resources/panel/NOTICE.md) for a route. */
function panelIconFor(
  route: WebviewRoute,
  extensionUri: vscode.Uri
): { light: vscode.Uri; dark: vscode.Uri } {
  const names: Record<WebviewRoute["view"], string> = {
    welcome: "streamlens",
    clusterForm: "cluster",
    clusterOverview: "overview",
    topicDetail: "topic",
    createTopic: "create",
    consumerGroupDetail: "group",
    messageViewer: "consumer",
    producer: "producer",
    schemaRegistry: "schema",
    brokerDetail: "broker",
    acls: "acl",
    clusterMetadata: "broker",
  };
  const file = `${names[route.view]}.svg`;
  return {
    light: vscode.Uri.joinPath(extensionUri, "resources", "panel", "light", file),
    dark: vscode.Uri.joinPath(extensionUri, "resources", "panel", "dark", file),
  };
}

/**
 * Owns the set of live StreamLens panels keyed by {@link panelKeyFor}. Opening
 * a route reveals its existing panel or creates a new editor tab. Each panel
 * receives its own consumer/producer controllers so concurrent consume/produce
 * sessions never collide.
 */
export class PanelManager {
  private readonly panels = new Map<string, StreamLensPanel>();

  constructor(private readonly deps: PanelDeps) {}

  /** Opens (or reveals) the panel that owns {@link route} and routes it there. */
  open(route: WebviewRoute): StreamLensPanel {
    const key = panelKeyFor(route);
    let panel = this.panels.get(key);
    if (!panel) {
      panel = new StreamLensPanel(this, this.deps, key, route);
      this.panels.set(key, panel);
    }
    panel.navigate(route);
    return panel;
  }

  /** Removes a disposed panel from the registry. */
  forget(key: string): void {
    this.panels.delete(key);
  }

  /**
   * Re-fetches data for every open document panel (cluster overview, topic
   * detail, consumer group detail, schema registry) and posts fresh payloads.
   * Live operational panels (consumer/producer) are left untouched. Used by the
   * periodic auto-refresh.
   */
  refreshAll(): void {
    for (const panel of this.panels.values()) {
      panel.reloadData();
    }
  }

  /**
   * Disposes every panel bound to a cluster. Used when a cluster is
   * disconnected or deleted so its live consume/produce sessions are stopped.
   * Cluster-bound keys are `"<type>:<clusterId>[:<rest>]"`; the shared
   * "primary" panel has no cluster segment and is left untouched. The cluster
   * overview survives a disconnect (it shows the disconnected state and a
   * Connect action) and is only closed when `includeOverview` is set.
   */
  closeForCluster(clusterId: string, includeOverview = false): void {
    for (const [key, panel] of [...this.panels.entries()]) {
      if (key.split(":")[1] !== clusterId) {
        continue;
      }
      if (!includeOverview && isOverviewKey(key)) {
        continue;
      }
      panel.dispose();
    }
  }

  /** Disposes every open panel (used on extension deactivate). */
  dispose(): void {
    for (const panel of [...this.panels.values()]) {
      panel.dispose();
    }
    this.panels.clear();
  }
}

/**
 * A single StreamLens webview panel (one editor tab). Acts as a host-driven
 * router: it is navigated between screens and exchanges typed messages with the
 * React app. Multiple panels can be live at once, managed by {@link PanelManager}.
 */
export class StreamLensPanel {
  private readonly panel: vscode.WebviewPanel;
  private readonly disposables: vscode.Disposable[] = [];
  private ready = false;
  private route: WebviewRoute;

  private readonly context: vscode.ExtensionContext;
  private readonly controller: ClusterController;
  private readonly manager: ClusterManager;
  private readonly topics: TopicController;
  private readonly groups: ConsumerGroupController;
  private readonly schemas: SchemaRegistryController;
  private readonly brokers: BrokerController;
  // Per-panel sessions so concurrent consume/produce never collide.
  private readonly consumer: MessageConsumerController;
  private readonly producer: MessageProducerController;
  private readonly presets: ProducerPresetStore;

  constructor(
    private readonly host: PanelManager,
    deps: PanelDeps,
    private readonly key: string,
    initialRoute: WebviewRoute
  ) {
    this.context = deps.context;
    this.controller = deps.controller;
    this.manager = deps.manager;
    this.topics = deps.topics;
    this.groups = deps.groups;
    this.schemas = deps.schemas;
    this.brokers = deps.brokers;
    this.consumer = new MessageConsumerController(deps.manager, deps.schemas);
    this.producer = new MessageProducerController(deps.manager, deps.schemas);
    this.presets = new ProducerPresetStore(deps.context.globalState);
    this.route = initialRoute;

    // Open in the editor group the user is working in. (activeTextEditor is
    // undefined while a webview has focus, which used to force column One.)
    this.panel = vscode.window.createWebviewPanel(
      "streamlens.panel",
      this.titleFor(initialRoute),
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        enableFindWidget: true,
        retainContextWhenHidden: true,
        localResourceRoots: [
          vscode.Uri.joinPath(deps.context.extensionUri, "webview-ui", "dist"),
        ],
      }
    );
    this.panel.iconPath = panelIconFor(initialRoute, deps.context.extensionUri);
    this.panel.webview.html = getWebviewHtml(
      this.panel.webview,
      deps.context.extensionUri,
      "StreamLens"
    );

    this.panel.webview.onDidReceiveMessage(
      (message: WebviewToHostMessage) => void this.handleMessage(message),
      undefined,
      this.disposables
    );

    // Refresh the displayed overview when the cluster's status changes. This
    // only pushes the current known state — it never initiates a connection,
    // otherwise a "connecting" event would re-enter connect() in a loop.
    this.manager.onDidChangeStatus(
      (clusterId) => {
        if (
          this.ready &&
          this.route.view === "clusterOverview" &&
          this.route.clusterId === clusterId
        ) {
          this.pushOverviewSnapshot(clusterId);
        }
      },
      undefined,
      this.disposables
    );

    this.panel.onDidDispose(() => this.dispose(), undefined, this.disposables);
  }

  /** Navigates the panel to a screen, revealing it first. */
  navigate(route: WebviewRoute): void {
    // A route that belongs to a different panel is delegated to the manager,
    // which reveals or creates that panel's own editor tab.
    if (panelKeyFor(route) !== this.key) {
      this.host.open(route);
      return;
    }
    // Leaving the message viewer stops any live consume session.
    if (this.route.view === "messageViewer" && route.view !== "messageViewer") {
      void this.consumer.stop();
    }
    // Leaving the producer stops any auto-produce loop.
    if (this.route.view === "producer" && route.view !== "producer") {
      void this.producer.stop();
    }
    this.route = route;
    this.panel.title = this.titleFor(route);
    this.panel.iconPath = panelIconFor(route, this.context.extensionUri);
    this.panel.reveal();
    if (this.ready) {
      this.post({ command: "navigate", payload: route });
      void this.loadRouteData(route);
    }
  }

  /**
   * Re-fetches and re-posts data for the current route without a full navigate
   * (keeps webview UI state). For live operational views (consumer/producer)
   * only the topic's registry schema is re-posted so a newly registered
   * key/value schema surfaces without disrupting the streaming session. Used by
   * the periodic auto-refresh.
   */
  reloadData(): void {
    if (!this.ready) {
      return;
    }
    if (this.route.view === "messageViewer" || this.route.view === "producer") {
      void this.postTopicSchema(this.route.clusterId, this.route.topic);
      return;
    }
    void this.loadRouteData(this.route);
  }

  private titleFor(route: WebviewRoute): string {
    return panelTitleFor(
      route,
      (id) => this.controller.list().find((c) => c.id === id)?.name ?? id
    );
  }

  /** Closes this panel if it is an operational (non-primary) tab. */
  private closeIfOperational(): void {
    if (this.key !== "primary") {
      this.panel.dispose();
    }
  }

  private post(message: HostToWebviewMessage): void {
    void this.panel.webview.postMessage(message);
  }

  private async loadRouteData(route: WebviewRoute): Promise<void> {
    if (route.view === "clusterOverview") {
      await this.postOverview(route.clusterId);
    } else if (route.view === "topicDetail") {
      await this.postTopicDetail(route.clusterId, route.topic);
    } else if (route.view === "consumerGroupDetail") {
      await this.postGroupDetail(route.clusterId, route.groupId);
    } else if (route.view === "brokerDetail") {
      await this.postBrokerDetail(route.clusterId, route.brokerId);
    } else if (route.view === "acls") {
      await this.postAcls(route.clusterId);
    } else if (route.view === "clusterMetadata") {
      await this.postMetadata(route.clusterId);
    } else if (route.view === "schemaRegistry") {
      await this.postSubjects(route.clusterId);
      await this.postClusterTopics(route.clusterId);
      if (route.editSubject) {
        await this.postSubjectDetail(route.clusterId, route.editSubject);
      }
    }
  }

  private async postBrokerDetail(
    clusterId: string,
    brokerId: number
  ): Promise<void> {
    const detail = await this.brokers.detail(clusterId, brokerId);
    this.post({ command: "brokerDetail", payload: detail });
  }

  private async postAcls(clusterId: string): Promise<void> {
    const acls = await this.brokers.acls(clusterId);
    this.post({ command: "aclList", payload: acls });
  }

  private async postMetadata(clusterId: string): Promise<void> {
    const metadata = await this.brokers.metadata(clusterId);
    this.post({ command: "clusterMetadata", payload: metadata });
  }

  private async postSubjects(clusterId: string): Promise<void> {
    try {
      const subjects = await this.schemas.listSubjects(clusterId);
      this.post({ command: "subjectList", payload: { clusterId, subjects } });
    } catch (err) {
      this.post({
        command: "subjectList",
        payload: { clusterId, subjects: [], error: toMessage(err) },
      });
    }
  }

  /** Posts the cluster's topic names so the schema editor can associate a
   * new subject with a topic (TopicNameStrategy). Never throws. */
  private async postClusterTopics(clusterId: string): Promise<void> {
    try {
      const topics = await this.topics.list(clusterId);
      this.post({
        command: "clusterTopics",
        payload: { clusterId, topics: topics.map((t) => t.name) },
      });
    } catch {
      this.post({ command: "clusterTopics", payload: { clusterId, topics: [] } });
    }
  }

  private async postSubjectDetail(
    clusterId: string,
    subject: string
  ): Promise<void> {
    try {
      const detail = await this.schemas.subjectDetail(clusterId, subject);
      this.post({ command: "subjectDetail", payload: detail });
    } catch (err) {
      void vscode.window.showErrorMessage(toMessage(err));
    }
  }

  private async postTopicSchema(
    clusterId: string,
    topic: string
  ): Promise<void> {
    const payload = await this.schemas.topicSchemas(clusterId, topic);
    this.post({ command: "topicSchema", payload });
  }

  /** Posts the saved producer presets for a cluster + topic. */
  private postPresets(clusterId: string, topic: string): void {
    const presets = this.presets.list(clusterId, topic);
    this.post({ command: "presetList", payload: { clusterId, topic, presets } });
  }

  private async postGroupDetail(
    clusterId: string,
    groupId: string
  ): Promise<void> {
    try {
      const detail = await this.groups.detail(clusterId, groupId);
      this.post({ command: "consumerGroupDetail", payload: detail });
    } catch (err) {
      this.post({
        command: "groupActionResult",
        payload: { ok: false, message: toMessage(err), groupId },
      });
    }
  }

  private async postTopicDetail(
    clusterId: string,
    topic: string
  ): Promise<void> {
    try {
      const detail = await this.topics.detail(clusterId, topic);
      this.post({ command: "topicDetail", payload: detail });
    } catch (err) {
      this.post({
        command: "topicActionResult",
        payload: { ok: false, message: toMessage(err) },
      });
    }
  }

  private async postOverview(clusterId: string): Promise<void> {
    try {
      const overview = await this.controller.getOverview(clusterId);
      this.post({ command: "clusterOverview", payload: overview });
    } catch (err) {
      const connection = this.controller
        .list()
        .find((c) => c.id === clusterId);
      this.post({
        command: "clusterOverview",
        payload: {
          id: clusterId,
          name: connection?.name ?? clusterId,
          status: "error",
          securityProtocol: connection?.securityProtocol ?? "PLAINTEXT",
          brokers: [],
          error: toMessage(err),
        },
      });
    }
  }

  /**
   * Posts the cluster's current known state without initiating a connection.
   * Used by the status-change subscription so live transitions
   * (connecting → connected/error) are reflected without re-entering connect().
   */
  private pushOverviewSnapshot(clusterId: string): void {
    const connection = this.controller.list().find((c) => c.id === clusterId);
    if (!connection) {
      return;
    }
    const snapshot = this.controller.getOverviewSnapshot(clusterId);
    this.post({ command: "clusterOverview", payload: snapshot });
  }

  private async handleMessage(message: WebviewToHostMessage): Promise<void> {
    switch (message.command) {
      case "ready": {
        this.ready = true;
        const version =
          (this.context.extension.packageJSON.version as string) ?? "0.0.0";
        this.post({
          command: "init",
          payload: { version, locale: vscode.env.language },
        });
        this.post({ command: "navigate", payload: this.route });
        await this.loadRouteData(this.route);
        return;
      }
      case "openAddForm": {
        this.navigate({ view: "clusterForm", mode: "add" });
        return;
      }
      case "saveCluster": {
        const error = this.controller.validate(message.payload);
        if (error) {
          this.post({
            command: "saveResult",
            payload: { ok: false, message: error },
          });
          return;
        }
        try {
          const connection = await this.controller.save(message.payload);
          this.post({
            command: "saveResult",
            payload: {
              ok: true,
              message: vscode.l10n.t("Saved: {0}", connection.name),
            },
          });
          this.navigate({
            view: "clusterOverview",
            clusterId: connection.id,
          });
          // The form is done; its tab would otherwise linger showing "Saved".
          this.panel.dispose();
        } catch (err) {
          this.post({
            command: "saveResult",
            payload: { ok: false, message: toMessage(err) },
          });
        }
        return;
      }
      case "testConnection": {
        const result = await this.controller.test(message.payload);
        this.post({ command: "testResult", payload: result });
        return;
      }
      case "requestOverview": {
        await this.postOverview(message.payload.clusterId);
        return;
      }
      case "connectCluster": {
        await this.postOverview(message.payload.clusterId);
        return;
      }
      case "disconnectCluster": {
        await this.controller.disconnect(message.payload.clusterId);
        // Close any operational tabs bound to this cluster so their live
        // consume/produce sessions are stopped, then reflect the disconnected
        // state without reconnecting on demand.
        this.host.closeForCluster(message.payload.clusterId);
        this.pushOverviewSnapshot(message.payload.clusterId);
        return;
      }
      case "editCluster": {
        const form = await this.controller.toFormData(
          message.payload.clusterId
        );
        if (form) {
          this.navigate({ view: "clusterForm", mode: "edit", form });
        }
        return;
      }
      case "requestBrokerDetail": {
        await this.postBrokerDetail(
          message.payload.clusterId,
          message.payload.brokerId
        );
        return;
      }
      case "requestAcls": {
        await this.postAcls(message.payload.clusterId);
        return;
      }
      case "requestMetadata": {
        await this.postMetadata(message.payload.clusterId);
        return;
      }
      case "openView": {
        this.host.open(message.payload);
        return;
      }
      case "showError": {
        void vscode.window.showErrorMessage(message.payload.message);
        return;
      }
      case "requestTopicDetail": {
        await this.postTopicDetail(
          message.payload.clusterId,
          message.payload.topic
        );
        return;
      }
      case "updateTopicConfig": {
        const result = await this.topics.updateConfig(
          message.payload.clusterId,
          message.payload.topic,
          message.payload.changes
        );
        this.post({ command: "topicActionResult", payload: result });
        if (result.ok) {
          await this.postTopicDetail(
            message.payload.clusterId,
            message.payload.topic
          );
        }
        return;
      }
      case "deleteTopic": {
        const deleteLabel = vscode.l10n.t("Delete");
        const confirm = await vscode.window.showWarningMessage(
          vscode.l10n.t(
            'Are you sure you want to delete topic "{0}"? This action cannot be undone.',
            message.payload.topic
          ),
          { modal: true },
          deleteLabel
        );
        if (confirm !== deleteLabel) {
          return;
        }
        const result = await this.topics.delete(
          message.payload.clusterId,
          message.payload.topic
        );
        this.post({ command: "topicActionResult", payload: result });
        if (result.ok) {
          void vscode.commands.executeCommand("streamlens.refresh");
          this.navigate({
            view: "clusterOverview",
            clusterId: message.payload.clusterId,
          });
          this.closeIfOperational();
        }
        return;
      }
      case "createTopic": {
        const result = await this.topics.create(message.payload);
        this.post({ command: "topicActionResult", payload: result });
        if (result.ok) {
          void vscode.commands.executeCommand("streamlens.refresh");
          this.navigate({
            view: "topicDetail",
            clusterId: message.payload.clusterId,
            topic: message.payload.name,
          });
          this.panel.dispose();
        }
        return;
      }
      case "requestGroupDetail": {
        await this.postGroupDetail(
          message.payload.clusterId,
          message.payload.groupId
        );
        return;
      }
      case "previewOffsetReset": {
        try {
          const preview = await this.groups.previewReset(message.payload);
          this.post({ command: "offsetResetPreview", payload: preview });
        } catch (err) {
          this.post({
            command: "groupActionResult",
            payload: {
              ok: false,
              message: toMessage(err),
              groupId: message.payload.groupId,
            },
          });
        }
        return;
      }
      case "applyOffsetReset": {
        const result = await this.groups.applyReset(message.payload);
        this.post({ command: "groupActionResult", payload: result });
        if (result.ok) {
          await this.postGroupDetail(
            message.payload.clusterId,
            message.payload.groupId
          );
          void vscode.commands.executeCommand("streamlens.refresh");
        }
        return;
      }
      case "deleteConsumerGroup": {
        const result = await this.groups.delete(
          message.payload.clusterId,
          message.payload.groupId
        );
        this.post({ command: "groupActionResult", payload: result });
        if (result.ok) {
          void vscode.commands.executeCommand("streamlens.refresh");
          this.navigate({
            view: "clusterOverview",
            clusterId: message.payload.clusterId,
          });
          this.closeIfOperational();
        }
        return;
      }
      case "startConsume": {
        try {
          await this.consumer.start(message.payload, {
            onBatch: (messages) =>
              this.post({ command: "consumedMessages", payload: messages }),
            onStatus: (status) =>
              this.post({ command: "consumeStatus", payload: status }),
          });
        } catch (err) {
          this.post({
            command: "consumeStatus",
            payload: { state: "error", received: 0, error: toMessage(err) },
          });
        }
        return;
      }
      case "stopConsume": {
        await this.consumer.stop();
        return;
      }
      case "produceMessages": {
        try {
          await this.producer.produce(message.payload, {
            onRecords: (records) =>
              this.post({ command: "producedRecords", payload: records }),
            onStatus: (status) =>
              this.post({ command: "produceStatus", payload: status }),
          });
        } catch (err) {
          this.post({
            command: "produceStatus",
            payload: { state: "error", produced: 0, error: toMessage(err) },
          });
        }
        return;
      }
      case "stopProduce": {
        await this.producer.stop();
        return;
      }
      case "requestPresets": {
        this.postPresets(message.payload.clusterId, message.payload.topic);
        return;
      }
      case "savePreset": {
        await this.presets.save(
          message.payload.clusterId,
          message.payload.topic,
          message.payload.preset
        );
        this.postPresets(message.payload.clusterId, message.payload.topic);
        return;
      }
      case "deletePreset": {
        await this.presets.delete(
          message.payload.clusterId,
          message.payload.topic,
          message.payload.id
        );
        this.postPresets(message.payload.clusterId, message.payload.topic);
        return;
      }
      case "requestTopicSchema": {
        await this.postTopicSchema(
          message.payload.clusterId,
          message.payload.topic
        );
        return;
      }
      case "requestSubjects": {
        await this.postSubjects(message.payload.clusterId);
        return;
      }
      case "requestClusterTopics": {
        await this.postClusterTopics(message.payload.clusterId);
        return;
      }
      case "requestSubjectDetail": {
        await this.postSubjectDetail(
          message.payload.clusterId,
          message.payload.subject
        );
        return;
      }
      case "requestSubjectVersion": {
        try {
          const detail = await this.schemas.subjectDetail(
            message.payload.clusterId,
            message.payload.subject
          );
          const version = await this.schemas.subjectVersion(
            message.payload.clusterId,
            message.payload.subject,
            message.payload.version
          );
          this.post({
            command: "subjectDetail",
            payload: { ...detail, current: version },
          });
        } catch (err) {
          void vscode.window.showErrorMessage(toMessage(err));
        }
        return;
      }
      case "validateSchema": {
        const result = this.schemas.validateSchema(
          message.payload.schemaType,
          message.payload.schema
        );
        this.post({ command: "schemaValidation", payload: result });
        return;
      }
      case "checkCompatibility": {
        try {
          const result = await this.schemas.checkCompatibility(
            message.payload.clusterId,
            message.payload.subject,
            message.payload.schema,
            message.payload.schemaType,
            message.payload.level
          );
          this.post({ command: "compatibilityResult", payload: result });
        } catch (err) {
          this.post({
            command: "compatibilityResult",
            payload: {
              subject: message.payload.subject,
              level: message.payload.level,
              compatible: false,
              messages: [toMessage(err)],
            },
          });
        }
        return;
      }
      case "registerSchema": {
        const result = await this.schemas.registerSchema(
          message.payload.clusterId,
          message.payload.subject,
          message.payload.schema,
          message.payload.schemaType
        );
        this.post({ command: "registerResult", payload: result });
        if (result.ok) {
          // Refresh the subject list + the newly registered subject's detail.
          await this.postSubjects(message.payload.clusterId);
          await this.postSubjectDetail(
            message.payload.clusterId,
            message.payload.subject
          );
        }
        return;
      }
    }
  }

  /** Disposes this panel and stops its sessions. */
  dispose(): void {
    this.host.forget(this.key);
    void this.consumer.stop();
    void this.producer.stop();
    while (this.disposables.length) {
      this.disposables.pop()?.dispose();
    }
    this.panel.dispose();
  }
}

function toMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

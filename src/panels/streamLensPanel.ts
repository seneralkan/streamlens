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
import type { MessageConsumerController } from "../messageConsumerController";
import type { MessageProducerController } from "../messageProducerController";
import { getWebviewHtml } from "./webviewHtml";

/**
 * Single StreamLens webview panel. Acts as a host-driven router: the extension
 * navigates it between screens (welcome, cluster form, cluster overview) and
 * exchanges typed messages with the React app.
 */
export class StreamLensPanel {
  private static current: StreamLensPanel | undefined;

  private readonly panel: vscode.WebviewPanel;
  private readonly disposables: vscode.Disposable[] = [];
  private ready = false;
  private route: WebviewRoute = { view: "welcome" };

  static show(
    context: vscode.ExtensionContext,
    controller: ClusterController,
    manager: ClusterManager,
    topics: TopicController,
    groups: ConsumerGroupController,
    consumer: MessageConsumerController,
    producer: MessageProducerController
  ): StreamLensPanel {
    const column = vscode.window.activeTextEditor?.viewColumn;
    if (StreamLensPanel.current) {
      StreamLensPanel.current.panel.reveal(column);
      return StreamLensPanel.current;
    }

    const panel = vscode.window.createWebviewPanel(
      "streamlens.panel",
      "StreamLens",
      column ?? vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [
          vscode.Uri.joinPath(context.extensionUri, "webview-ui", "dist"),
        ],
      }
    );

    StreamLensPanel.current = new StreamLensPanel(
      panel,
      context,
      controller,
      manager,
      topics,
      groups,
      consumer,
      producer
    );
    return StreamLensPanel.current;
  }

  private constructor(
    panel: vscode.WebviewPanel,
    private readonly context: vscode.ExtensionContext,
    private readonly controller: ClusterController,
    private readonly manager: ClusterManager,
    private readonly topics: TopicController,
    private readonly groups: ConsumerGroupController,
    private readonly consumer: MessageConsumerController,
    private readonly producer: MessageProducerController
  ) {
    this.panel = panel;
    this.panel.webview.html = getWebviewHtml(
      panel.webview,
      context.extensionUri,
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
    // Leaving the message viewer stops any live consume session.
    if (this.route.view === "messageViewer" && route.view !== "messageViewer") {
      void this.consumer.stop();
    }
    // Leaving the producer stops any auto-produce loop.
    if (this.route.view === "producer" && route.view !== "producer") {
      void this.producer.stop();
    }
    this.route = route;
    this.panel.reveal();
    if (this.ready) {
      this.post({ command: "navigate", payload: route });
      void this.loadRouteData(route);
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
    }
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
        this.post({ command: "init", payload: { version } });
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
            payload: { ok: true, message: `Kaydedildi: ${connection.name}` },
          });
          this.navigate({
            view: "clusterOverview",
            clusterId: connection.id,
          });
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
        await this.postOverview(message.payload.clusterId);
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
        const result = await this.topics.delete(
          message.payload.clusterId,
          message.payload.topic
        );
        this.post({ command: "topicActionResult", payload: result });
        if (result.ok) {
          this.navigate({
            view: "clusterOverview",
            clusterId: message.payload.clusterId,
          });
          void vscode.commands.executeCommand("streamlens.refresh");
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
    }
  }

  private dispose(): void {
    StreamLensPanel.current = undefined;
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

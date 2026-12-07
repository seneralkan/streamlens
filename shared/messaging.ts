/**
 * Shared message contracts between the extension host and the webview.
 *
 * Both sides import from this module so the `{ command, payload }` shape stays
 * type-safe. Host → webview messages and webview → host messages are modelled
 * as discriminated unions keyed by `command`.
 */

import type { AclList } from "./acl";
import type {
  BrokerDetail,
  ClusterFormData,
  ClusterMetadata,
  ClusterOverview,
  ConnectionResult,
} from "./cluster";
import type {
  CreateTopicRequest,
  TopicActionResult,
  TopicConfigChange,
  TopicDetail,
} from "./topic";
import type {
  ConsumerGroupDetail,
  GroupActionResult,
  OffsetResetPreview,
  OffsetResetRequest,
} from "./consumerGroup";
import type {
  ConsumedMessage,
  ConsumeOptions,
  ConsumeStatus,
  ProduceOptions,
  ProducedRecord,
  ProducerPreset,
  ProduceStatus,
} from "./message";
import type {
  CompatibilityCheckResult,
  SchemaRegisterResult,
  SchemaType,
  SchemaValidationResult,
  SubjectDetail,
  SubjectSummary,
  TopicSchemas,
} from "./schema";

/** A screen the webview can render, with its initial data. */
export type WebviewRoute =
  | { view: "welcome" }
  | { view: "clusterForm"; mode: "add" | "edit"; form?: ClusterFormData }
  | { view: "clusterOverview"; clusterId: string }
  | { view: "brokerDetail"; clusterId: string; brokerId: number }
  | { view: "acls"; clusterId: string }
  | { view: "clusterMetadata"; clusterId: string }
  | { view: "topicDetail"; clusterId: string; topic: string }
  | { view: "createTopic"; clusterId: string }
  | { view: "consumerGroupDetail"; clusterId: string; groupId: string }
  | { view: "messageViewer"; clusterId: string; topic: string }
  | { view: "producer"; clusterId: string; topic: string }
  | { view: "schemaRegistry"; clusterId: string; editSubject?: string; create?: boolean };

/** Messages sent from the webview to the extension host. */
export type WebviewToHostMessage =
  | { command: "ready"; payload?: undefined }
  | { command: "openAddForm"; payload?: undefined }
  | { command: "saveCluster"; payload: ClusterFormData }
  | { command: "testConnection"; payload: ClusterFormData }
  | { command: "requestOverview"; payload: { clusterId: string } }
  | { command: "connectCluster"; payload: { clusterId: string } }
  | { command: "disconnectCluster"; payload: { clusterId: string } }
  | { command: "editCluster"; payload: { clusterId: string } }
  | {
      command: "requestBrokerDetail";
      payload: { clusterId: string; brokerId: number };
    }
  | { command: "requestAcls"; payload: { clusterId: string } }
  | { command: "requestMetadata"; payload: { clusterId: string } }
  | { command: "requestTopicDetail"; payload: { clusterId: string; topic: string } }
  | {
      command: "updateTopicConfig";
      payload: { clusterId: string; topic: string; changes: TopicConfigChange[] };
    }
  | { command: "deleteTopic"; payload: { clusterId: string; topic: string } }
  | { command: "createTopic"; payload: CreateTopicRequest }
  | {
      command: "requestGroupDetail";
      payload: { clusterId: string; groupId: string };
    }
  | { command: "previewOffsetReset"; payload: OffsetResetRequest }
  | { command: "applyOffsetReset"; payload: OffsetResetRequest }
  | {
      command: "deleteConsumerGroup";
      payload: { clusterId: string; groupId: string };
    }
  | { command: "startConsume"; payload: ConsumeOptions }
  | { command: "stopConsume"; payload?: undefined }
  | { command: "produceMessages"; payload: ProduceOptions }
  | { command: "stopProduce"; payload?: undefined }
  | {
      command: "requestPresets";
      payload: { clusterId: string; topic: string };
    }
  | {
      command: "savePreset";
      payload: { clusterId: string; topic: string; preset: ProducerPreset };
    }
  | {
      command: "deletePreset";
      payload: { clusterId: string; topic: string; id: string };
    }
  | { command: "requestTopicSchema"; payload: { clusterId: string; topic: string } }
  | { command: "requestSubjects"; payload: { clusterId: string } }
  | {
      command: "requestSubjectDetail";
      payload: { clusterId: string; subject: string };
    }
  | {
      command: "requestSubjectVersion";
      payload: { clusterId: string; subject: string; version: number };
    }
  | {
      command: "validateSchema";
      payload: { schemaType: SchemaType; schema: string };
    }
  | {
      command: "checkCompatibility";
      payload: {
        clusterId: string;
        subject: string;
        schemaType: SchemaType;
        schema: string;
        level?: string;
      };
    }
  | {
      command: "registerSchema";
      payload: {
        clusterId: string;
        subject: string;
        schemaType: SchemaType;
        schema: string;
      };
    }
  | { command: "requestClusterTopics"; payload: { clusterId: string } }
  | { command: "showError"; payload: { message: string } }
  /** Opens (or reveals) the editor tab that owns a route, e.g. a consumer. */
  | { command: "openView"; payload: WebviewRoute };

/** Messages sent from the extension host to the webview. */
export type HostToWebviewMessage =
  | { command: "init"; payload: { version: string; locale: string } }
  | { command: "navigate"; payload: WebviewRoute }
  | { command: "clusterOverview"; payload: ClusterOverview }
  | { command: "brokerDetail"; payload: BrokerDetail }
  | { command: "aclList"; payload: AclList }
  | { command: "clusterMetadata"; payload: ClusterMetadata }
  | { command: "testResult"; payload: ConnectionResult }
  | { command: "saveResult"; payload: ConnectionResult }
  | { command: "topicDetail"; payload: TopicDetail }
  | { command: "topicActionResult"; payload: TopicActionResult }
  | { command: "consumerGroupDetail"; payload: ConsumerGroupDetail }
  | { command: "offsetResetPreview"; payload: OffsetResetPreview }
  | { command: "groupActionResult"; payload: GroupActionResult }
  | { command: "consumedMessages"; payload: ConsumedMessage[] }
  | { command: "consumeStatus"; payload: ConsumeStatus }
  | { command: "producedRecords"; payload: ProducedRecord[] }
  | { command: "produceStatus"; payload: ProduceStatus }
  | {
      command: "presetList";
      payload: { clusterId: string; topic: string; presets: ProducerPreset[] };
    }
  | { command: "topicSchema"; payload: TopicSchemas }
  | {
      command: "subjectList";
      payload: { clusterId: string; subjects: SubjectSummary[]; error?: string };
    }
  | { command: "subjectDetail"; payload: SubjectDetail }
  | { command: "schemaValidation"; payload: SchemaValidationResult }
  | { command: "compatibilityResult"; payload: CompatibilityCheckResult }
  | { command: "registerResult"; payload: SchemaRegisterResult }
  | { command: "clusterTopics"; payload: { clusterId: string; topics: string[] } };

/** Convenience command-name unions. */
export type WebviewCommand = WebviewToHostMessage["command"];
export type HostCommand = HostToWebviewMessage["command"];

/** Narrow a host message by its command discriminant. */
export type HostMessageOf<C extends HostCommand> = Extract<
  HostToWebviewMessage,
  { command: C }
>;

/** Narrow a webview message by its command discriminant. */
export type WebviewMessageOf<C extends WebviewCommand> = Extract<
  WebviewToHostMessage,
  { command: C }
>;

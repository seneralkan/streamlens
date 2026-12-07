import { useEffect, useRef, useState } from "react";
import { onHostMessage, vscode } from "./vscode";
import type { WebviewRoute } from "../../shared/messaging";
import type {
  BrokerDetail,
  ClusterMetadata,
  ClusterOverview,
  ConnectionResult,
} from "../../shared/cluster";
import type { AclList } from "../../shared/acl";
import type { TopicActionResult, TopicDetail } from "../../shared/topic";
import type {
  ConsumerGroupDetail,
  GroupActionResult,
  OffsetResetPreview,
} from "../../shared/consumerGroup";
import type {
  ConsumedMessage,
  ConsumeOptions,
  ConsumeStatus,
  ProducedRecord,
  ProduceOptions,
  ProducerPreset,
  ProduceStatus,
} from "../../shared/message";
import type {
  CompatibilityCheckResult,
  SchemaRegisterResult,
  SchemaValidationResult,
  SubjectDetail,
  SubjectSummary,
  TopicSchemas,
} from "../../shared/schema";
import Welcome from "./components/Welcome";
import ClusterForm from "./components/ClusterForm";
import ClusterOverviewView from "./components/ClusterOverviewView";
import TopicDetailView from "./components/TopicDetailView";
import CreateTopicView from "./components/CreateTopicView";
import ConsumerGroupDetailView from "./components/ConsumerGroupDetailView";
import MessageViewer from "./components/MessageViewer";
import ProducerView from "./components/ProducerView";
import SchemaRegistryView from "./components/SchemaRegistryView";
import BrokerDetailView from "./components/BrokerDetailView";
import AclView from "./components/AclView";
import ClusterMetadataView from "./components/ClusterMetadataView";
import { I18nProvider, normalizeLocale, type Locale } from "./i18n";

/** Hard cap on the viewer ring buffer regardless of user setting. */
const MAX_BUFFER = 10000;

export default function App() {
  const [version, setVersion] = useState("…");
  const [locale, setLocale] = useState<Locale>("en");
  const [route, setRoute] = useState<WebviewRoute>({ view: "welcome" });
  const [overview, setOverview] = useState<ClusterOverview | undefined>();
  const [brokerDetail, setBrokerDetail] = useState<BrokerDetail | undefined>();
  const [acls, setAcls] = useState<AclList | undefined>();
  const [metadata, setMetadata] = useState<ClusterMetadata | undefined>();
  const [testResult, setTestResult] = useState<ConnectionResult | undefined>();
  const [saveResult, setSaveResult] = useState<ConnectionResult | undefined>();
  const [topicDetail, setTopicDetail] = useState<TopicDetail | undefined>();
  const [topicResult, setTopicResult] = useState<
    TopicActionResult | undefined
  >();
  const [groupDetail, setGroupDetail] = useState<
    ConsumerGroupDetail | undefined
  >();
  const [offsetPreview, setOffsetPreview] = useState<
    OffsetResetPreview | undefined
  >();
  const [groupResult, setGroupResult] = useState<
    GroupActionResult | undefined
  >();
  const [messages, setMessages] = useState<ConsumedMessage[]>([]);
  const [consumeStatus, setConsumeStatus] = useState<
    ConsumeStatus | undefined
  >();
  const [bufferLimit, setBufferLimit] = useState(500);
  // Keep the current limit in a ref so the streaming handler trims correctly
  // without re-subscribing on every change.
  const bufferLimitRef = useRef(bufferLimit);
  bufferLimitRef.current = bufferLimit;
  const [producedRecords, setProducedRecords] = useState<ProducedRecord[]>([]);
  const [produceStatus, setProduceStatus] = useState<
    ProduceStatus | undefined
  >();
  const [producerPresets, setProducerPresets] = useState<ProducerPreset[]>([]);
  const [subjectList, setSubjectList] = useState<SubjectSummary[] | undefined>();
  const [subjectError, setSubjectError] = useState<string | undefined>();
  const [subjectDetail, setSubjectDetail] = useState<
    SubjectDetail | undefined
  >();
  const [schemaValidation, setSchemaValidation] = useState<
    SchemaValidationResult | undefined
  >();
  const [compatibility, setCompatibility] = useState<
    CompatibilityCheckResult | undefined
  >();
  const [registerResult, setRegisterResult] = useState<
    SchemaRegisterResult | undefined
  >();
  const [clusterTopics, setClusterTopics] = useState<string[] | undefined>();
  const [topicSchema, setTopicSchema] = useState<TopicSchemas | undefined>();

  useEffect(() => {
    const unsubscribe = onHostMessage((message) => {
      switch (message.command) {
        case "init":
          setVersion(message.payload.version);
          setLocale(normalizeLocale(message.payload.locale));
          break;
        case "navigate":
          setRoute(message.payload);
          // Clear transient state when switching screens.
          setTestResult(undefined);
          setSaveResult(undefined);
          setTopicResult(undefined);
          if (message.payload.view !== "clusterOverview") {
            setOverview(undefined);
          }
          if (message.payload.view !== "brokerDetail") {
            setBrokerDetail(undefined);
          }
          if (message.payload.view !== "acls") {
            setAcls(undefined);
          }
          if (message.payload.view !== "topicDetail") {
            setTopicDetail(undefined);
          }
          if (message.payload.view !== "consumerGroupDetail") {
            setGroupDetail(undefined);
            setOffsetPreview(undefined);
            setGroupResult(undefined);
          }
          if (message.payload.view !== "messageViewer") {
            setMessages([]);
            setConsumeStatus(undefined);
          }
          if (message.payload.view !== "producer") {
            setProducedRecords([]);
            setProduceStatus(undefined);
            setProducerPresets([]);
          }
          if (
            message.payload.view !== "topicDetail" &&
            message.payload.view !== "messageViewer" &&
            message.payload.view !== "producer"
          ) {
            setTopicSchema(undefined);
          }
          if (message.payload.view !== "schemaRegistry") {
            setSubjectList(undefined);
            setSubjectError(undefined);
            setSubjectDetail(undefined);
            setSchemaValidation(undefined);
            setCompatibility(undefined);
            setRegisterResult(undefined);
            setClusterTopics(undefined);
          }
          break;
        case "clusterOverview":
          setOverview(message.payload);
          break;
        case "brokerDetail":
          setBrokerDetail(message.payload);
          break;
        case "aclList":
          setAcls(message.payload);
          break;
        case "clusterMetadata":
          setMetadata(message.payload);
          break;
        case "testResult":
          setTestResult(message.payload);
          break;
        case "saveResult":
          setSaveResult(message.payload);
          break;
        case "topicDetail":
          setTopicDetail(message.payload);
          break;
        case "topicActionResult":
          setTopicResult(message.payload);
          break;
        case "consumerGroupDetail":
          setGroupDetail(message.payload);
          break;
        case "offsetResetPreview":
          setOffsetPreview(message.payload);
          break;
        case "groupActionResult":
          setGroupResult(message.payload);
          break;
        case "consumedMessages":
          setMessages((prev) => {
            const next = prev.concat(message.payload);
            const limit = Math.min(bufferLimitRef.current, MAX_BUFFER);
            return next.length > limit ? next.slice(next.length - limit) : next;
          });
          break;
        case "consumeStatus":
          setConsumeStatus(message.payload);
          break;
        case "producedRecords":
          setProducedRecords((prev) => {
            const next = prev.concat(message.payload);
            const limit = Math.min(bufferLimitRef.current, MAX_BUFFER);
            return next.length > limit ? next.slice(next.length - limit) : next;
          });
          break;
        case "produceStatus":
          setProduceStatus(message.payload);
          break;
        case "presetList":
          setProducerPresets(message.payload.presets);
          break;
        case "topicSchema":
          setTopicSchema(message.payload);
          break;
        case "subjectList":
          setSubjectList(message.payload.subjects);
          setSubjectError(message.payload.error);
          break;
        case "subjectDetail":
          setSubjectDetail(message.payload);
          break;
        case "schemaValidation":
          setSchemaValidation(message.payload);
          break;
        case "compatibilityResult":
          setCompatibility(message.payload);
          break;
        case "registerResult":
          setRegisterResult(message.payload);
          break;
        case "clusterTopics":
          setClusterTopics(message.payload.topics);
          break;
      }
    });

    vscode.postMessage({ command: "ready" });
    return unsubscribe;
  }, []);

  // Every screen owns its header and scroll regions. Operational screens
  // (consumer/producer) split into panes; document screens scroll as a page.
  // Both live inside a bounded, full-viewport flex column so overflow
  // containers get a real height to scroll within.
  const isFullBleed =
    route.view === "messageViewer" || route.view === "producer";

  return (
    <I18nProvider locale={locale}>
      <div className="font-vscode text-vscode-fg h-screen flex flex-col overflow-hidden">
      {isFullBleed ? (
        <div className="flex-1 min-h-0 flex flex-col">
          {route.view === "messageViewer" && (
            <MessageViewer
              clusterId={route.clusterId}
              topic={route.topic}
              messages={messages}
              status={consumeStatus}
              bufferLimit={bufferLimit}
              schema={topicSchema}
              onStart={(options: ConsumeOptions) =>
                vscode.postMessage({
                  command: "startConsume",
                  payload: options,
                })
              }
              onStop={() => vscode.postMessage({ command: "stopConsume" })}
              onClear={() => setMessages([])}
              onBufferLimitChange={setBufferLimit}
            />
          )}
          {route.view === "producer" && (
            <ProducerView
              clusterId={route.clusterId}
              topic={route.topic}
              records={producedRecords}
              status={produceStatus}
              schema={topicSchema}
              presets={producerPresets}
              onProduce={(options: ProduceOptions) =>
                vscode.postMessage({
                  command: "produceMessages",
                  payload: options,
                })
              }
              onStop={() => vscode.postMessage({ command: "stopProduce" })}
              onClear={() => setProducedRecords([])}
              onSavePreset={(preset: ProducerPreset) =>
                vscode.postMessage({
                  command: "savePreset",
                  payload: {
                    clusterId: route.clusterId,
                    topic: route.topic,
                    preset,
                  },
                })
              }
              onDeletePreset={(id: string) =>
                vscode.postMessage({
                  command: "deletePreset",
                  payload: {
                    clusterId: route.clusterId,
                    topic: route.topic,
                    id,
                  },
                })
              }
            />
          )}
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          {route.view === "welcome" && <Welcome version={version} />}
          {route.view === "clusterForm" && (
            <ClusterForm
              mode={route.mode}
              initial={route.form}
              testResult={testResult}
              saveResult={saveResult}
            />
          )}
          {route.view === "clusterOverview" && (
            <ClusterOverviewView overview={overview} />
          )}
          {route.view === "brokerDetail" && (
            <BrokerDetailView
              clusterId={route.clusterId}
              brokerId={route.brokerId}
              detail={brokerDetail}
            />
          )}
          {route.view === "acls" && (
            <AclView clusterId={route.clusterId} acls={acls} />
          )}
          {route.view === "clusterMetadata" && (
            <ClusterMetadataView clusterId={route.clusterId} metadata={metadata} />
          )}
          {route.view === "topicDetail" && (
            <TopicDetailView
              clusterId={route.clusterId}
              topic={route.topic}
              detail={topicDetail}
              result={topicResult}
              schema={topicSchema}
            />
          )}
          {route.view === "createTopic" && (
            <CreateTopicView clusterId={route.clusterId} result={topicResult} />
          )}
          {route.view === "consumerGroupDetail" && (
            <ConsumerGroupDetailView
              clusterId={route.clusterId}
              groupId={route.groupId}
              detail={groupDetail}
              preview={offsetPreview}
              result={groupResult}
            />
          )}
          {route.view === "schemaRegistry" && (
            <SchemaRegistryView
              clusterId={route.clusterId}
              subjects={subjectList}
              error={subjectError}
              detail={subjectDetail}
              create={route.create}
              editSubject={route.editSubject}
              topics={clusterTopics}
              validation={schemaValidation}
              compatibility={compatibility}
              registerResult={registerResult}
            />
          )}
        </div>
      )}
      </div>
    </I18nProvider>
  );
}

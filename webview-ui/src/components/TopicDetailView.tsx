import { useEffect, useMemo, useState } from "react";
import type {
  TopicActionResult,
  TopicConfigEntry,
  TopicDetail,
} from "../../../shared/topic";
import type { SchemaVersionInfo, TopicSchemas } from "../../../shared/schema";
import { SCHEMA_TYPE_LABEL } from "../../../shared/schema";
import { vscode } from "../vscode";
import { useT } from "../i18n";
import {
  Banner,
  Button,
  Checkbox,
  CodeBlock,
  EmptyState,
  Icon,
  IconButton,
  Loading,
  Notice,
  PageHeader,
  Properties,
  SearchInput,
  StatusDot,
  Tabs,
  Tag,
  TextInput,
  ToolbarSeparator,
} from "./ui";

type TopicTab = "partitions" | "configuration" | "schema";

/** i18n keys for config sources; shared with the broker detail view. */
export const SOURCE_LABEL_KEY: Record<TopicConfigEntry["source"], string> = {
  topic: "topic.configSource.topic",
  "dynamic-broker": "topic.configSource.dynamicBroker",
  "static-broker": "topic.configSource.staticBroker",
  default: "topic.configSource.default",
  unknown: "topic.configSource.unknown",
};

/** Pretty-prints Avro/JSON schema text; leaves Protobuf as-is. */
function formatSchema(schema: string, type: string): string {
  if (type === "PROTOBUF") {
    return schema;
  }
  try {
    return JSON.stringify(JSON.parse(schema), null, 2);
  } catch {
    return schema;
  }
}

export default function TopicDetailView({
  clusterId,
  topic,
  detail,
  result,
  schema,
}: {
  clusterId: string;
  topic: string;
  detail?: TopicDetail;
  result?: TopicActionResult;
  schema?: TopicSchemas;
}) {
  const t = useT();
  // Local edits to config values, keyed by config name.
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [configFilter, setConfigFilter] = useState("");
  const [overriddenOnly, setOverriddenOnly] = useState(false);
  const [tab, setTab] = useState<TopicTab>("partitions");

  const original = useMemo(() => {
    const map: Record<string, string> = {};
    detail?.configs.forEach((c) => {
      map[c.name] = c.value ?? "";
    });
    return map;
  }, [detail]);

  const changes = useMemo(
    () =>
      Object.entries(edits)
        .filter(([name, value]) => value !== (original[name] ?? ""))
        .map(([name, value]) => ({ name, value })),
    [edits, original]
  );

  const filteredConfigs = useMemo(() => {
    if (!detail) {
      return [];
    }
    const q = configFilter.trim().toLowerCase();
    return detail.configs.filter((c) => {
      if (overriddenOnly && c.source === "default") {
        return false;
      }
      if (q === "") {
        return true;
      }
      return (
        c.name.toLowerCase().includes(q) ||
        (c.value ?? "").toLowerCase().includes(q)
      );
    });
  }, [detail, configFilter, overriddenOnly]);

  // Resolve the topic's registry schema lazily once the topic detail is loaded.
  useEffect(() => {
    vscode.postMessage({
      command: "requestTopicSchema",
      payload: { clusterId, topic },
    });
  }, [clusterId, topic]);

  if (!detail || detail.name !== topic) {
    return <Loading label={t("topic.loading")} />;
  }

  const refresh = () => {
    vscode.postMessage({
      command: "requestTopicDetail",
      payload: { clusterId, topic },
    });
    vscode.postMessage({
      command: "requestTopicSchema",
      payload: { clusterId, topic },
    });
  };

  const saveConfig = () => {
    if (changes.length === 0) {
      return;
    }
    vscode.postMessage({
      command: "updateTopicConfig",
      payload: { clusterId, topic, changes },
    });
    setEdits({});
  };

  const remove = () =>
    vscode.postMessage({
      command: "deleteTopic",
      payload: { clusterId, topic },
    });

  const replicationFactor = detail.partitions[0]?.replicas.length ?? 0;
  const anyUnderReplicated = detail.partitions.some(
    (p) => p.isr.length < p.replicas.length
  );
  const overriddenCount = detail.configs.filter(
    (c) => c.source !== "default"
  ).length;

  const open = (view: "messageViewer" | "producer") =>
    vscode.postMessage({
      command: "openView",
      payload: { view, clusterId, topic },
    });

  return (
    <div className="h-full flex flex-col min-h-0">
      <PageHeader
        icon={detail.isInternal ? "lock" : "symbol-event"}
        kind={detail.isInternal ? `${t("topic.kind")} · ${t("topic.internal")}` : t("topic.kind")}
        title={detail.name}
        mono
        status={
          anyUnderReplicated ? (
            <StatusDot tone="warn" label={t("topic.underReplicated")} />
          ) : (
            <StatusDot tone="ok" label={t("topic.healthy")} />
          )
        }
        actions={
          <>
            <IconButton
              icon="refresh"
              label={t("common.refresh")}
              onClick={refresh}
            />
            {!detail.isInternal && (
              <IconButton
                icon="trash"
                label={t("topic.deleteTopic")}
                onClick={remove}
              />
            )}
            <ToolbarSeparator />
            <Button
              variant="secondary"
              icon="send"
              onClick={() => open("producer")}
            >
              {t("topic.produce")}
            </Button>
            <Button icon="play" onClick={() => open("messageViewer")}>
              {t("topic.consume")}
            </Button>
          </>
        }
      >
        <Properties
          items={[
            { label: t("consumer.partitions"), value: detail.partitions.length },
            {
              label: t("createTopic.replicationFactor"),
              value: replicationFactor,
            },
            {
              label: t("topic.totalMessages"),
              value: detail.totalMessages.toLocaleString(),
            },
            {
              label: t("topic.overriddenConfigs"),
              value: overriddenCount,
            },
            !!schema?.value && {
              label: t("topic.valueSchema"),
              value: (
                <>
                  <span className="sl-mono">{schema.value.subject}</span>
                  <Tag>{SCHEMA_TYPE_LABEL[schema.value.schemaType]}</Tag>
                </>
              ),
            },
            !!schema?.key && {
              label: t("topic.keySchema"),
              value: (
                <>
                  <span className="sl-mono">{schema.key.subject}</span>
                  <Tag>{SCHEMA_TYPE_LABEL[schema.key.schemaType]}</Tag>
                </>
              ),
            },
          ]}
        />
      </PageHeader>

      {result && (
        <div className="px-5 pb-3">
          <Banner ok={result.ok}>{result.message}</Banner>
        </div>
      )}

      <Tabs<TopicTab>
        active={tab}
        onChange={setTab}
        tabs={[
          {
            id: "partitions",
            label: t("consumer.partitions"),
            count: detail.partitions.length,
          },
          {
            id: "configuration",
            label: t("topic.configuration"),
            count: detail.configs.length,
          },
          { id: "schema", label: t("topic.schema") },
        ]}
      />

      <div className="flex-1 min-h-0 overflow-auto" role="tabpanel">
        {tab === "partitions" && (
          <table className="sl-table">
            <thead>
              <tr>
                <th className="pl-5">{t("common.partition")}</th>
                <th>{t("topic.leader")}</th>
                <th>{t("topic.replicas")}</th>
                <th>{t("topic.isr")}</th>
                <th>{t("topic.offline")}</th>
                <th className="num">{t("topic.low")}</th>
                <th className="num">{t("topic.high")}</th>
                <th className="num pr-5">{t("topic.message")}</th>
              </tr>
            </thead>
            <tbody className="sl-mono">
              {detail.partitions.map((p) => {
                const underReplicated = p.isr.length < p.replicas.length;
                return (
                  <tr key={p.partition}>
                    <td className="pl-5">{p.partition}</td>
                    <td>{p.leader}</td>
                    <td>{p.replicas.join(", ")}</td>
                    <td
                      style={
                        underReplicated ? { color: "var(--sl-warn)" } : undefined
                      }
                    >
                      <span className="inline-flex items-center gap-1">
                        {p.isr.join(", ")}
                        {underReplicated && (
                          <Icon
                            name="warning"
                            className="text-[13px]"
                          />
                        )}
                      </span>
                    </td>
                    <td className={p.offlineReplicas.length ? "" : "sl-cell-muted"}>
                      {p.offlineReplicas.length
                        ? p.offlineReplicas.join(", ")
                        : "—"}
                    </td>
                    <td className="num">{p.low}</td>
                    <td className="num">{p.high}</td>
                    <td className="num pr-5">
                      {p.messageCount.toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {tab === "configuration" && (
          <div className="flex flex-col min-h-full">
            <div className="flex items-center gap-4 px-5 py-2.5 flex-wrap">
              <SearchInput
                value={configFilter}
                onChange={setConfigFilter}
                placeholder={t("topic.searchConfig")}
                className="flex-1 min-w-[180px] max-w-[420px]"
                mono
              />
              <Checkbox
                checked={overriddenOnly}
                onChange={setOverriddenOnly}
                label={t("topic.overriddenOnly")}
              />
            </div>
            <table className="sl-table">
              <thead>
                <tr>
                  <th className="pl-5 w-[38%]">{t("topic.configName")}</th>
                  <th>{t("common.value")}</th>
                  <th className="w-40 pr-5">{t("topic.source")}</th>
                </tr>
              </thead>
              <tbody>
                {filteredConfigs.length === 0 ? (
                  <tr>
                    <td colSpan={3}>
                      <EmptyState icon="filter">
                        {t("topic.noConfigMatch")}
                      </EmptyState>
                    </td>
                  </tr>
                ) : (
                  filteredConfigs.map((c) => {
                    const value = edits[c.name] ?? c.value ?? "";
                    const changed = value !== (original[c.name] ?? "");
                    const overridden = c.source !== "default";
                    return (
                      <tr key={c.name}>
                        <td className="pl-5 sl-mono break-all">
                          <span className="inline-flex items-center gap-1.5">
                            {c.name}
                            {c.isReadOnly && (
                              <Icon
                                name="lock-small"
                                className="text-vscode-desc"
                              />
                            )}
                          </span>
                        </td>
                        <td className="py-1">
                          {c.isReadOnly ? (
                            <span className="sl-mono break-all text-vscode-desc">
                              {c.isSensitive ? "••••••" : c.value || "—"}
                            </span>
                          ) : (
                            <TextInput
                              value={value}
                              aria-label={c.name}
                              className={`w-full sl-mono ${changed ? "sl-input--dirty" : ""}`}
                              onChange={(e) =>
                                setEdits((prev) => ({
                                  ...prev,
                                  [c.name]: e.target.value,
                                }))
                              }
                            />
                          )}
                        </td>
                        <td
                          className={`pr-5 whitespace-nowrap ${overridden ? "" : "text-vscode-desc"}`}
                        >
                          {t(SOURCE_LABEL_KEY[c.source])}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            {changes.length > 0 && (
              <div className="sticky bottom-0 mt-auto flex items-center gap-3 px-5 py-2 border-t border-vscode-border bg-vscode-bg">
                <span className="flex-1 min-w-0 truncate text-vscode-desc text-xs">
                  {t("topic.changedKeysApplied", {
                    keys: changes.map((c) => c.name).join(", "),
                  })}
                </span>
                <Button variant="secondary" onClick={() => setEdits({})}>
                  {t("topic.discard")}
                </Button>
                <Button onClick={saveConfig}>
                  {t("topic.saveChanges", { count: changes.length })}
                </Button>
              </div>
            )}
          </div>
        )}

        {tab === "schema" && <TopicSchemaSection schema={schema} />}
      </div>
    </div>
  );
}

/** Shows the topic's key/value schemas resolved from the Schema Registry. */
function TopicSchemaSection({ schema }: { schema?: TopicSchemas }) {
  const t = useT();

  if (!schema) {
    return <Loading label={t("topic.schemaLoading")} />;
  }
  if (!schema.registryConfigured) {
    return (
      <EmptyState icon="symbol-structure">
        {t("topic.schemaNotConfigured")}
      </EmptyState>
    );
  }
  if (schema.error) {
    return (
      <div className="p-5">
        <Notice tone="error">
          {t("topic.schemaError", { error: schema.error })}
        </Notice>
      </div>
    );
  }
  if (!schema.key && !schema.value) {
    return (
      <EmptyState icon="symbol-structure">{t("topic.schemaNone")}</EmptyState>
    );
  }
  return (
    <div className="p-5 grid grid-cols-1 xl:grid-cols-2 gap-6">
      {schema.key && (
        <SchemaSubjectBlock label={t("topic.schemaKey")} info={schema.key} />
      )}
      {schema.value && (
        <SchemaSubjectBlock label={t("topic.schemaValue")} info={schema.value} />
      )}
    </div>
  );
}

function SchemaSubjectBlock({
  label,
  info,
}: {
  label: string;
  info: SchemaVersionInfo;
}) {
  const t = useT();
  return (
    <div className="flex flex-col gap-2 min-w-0">
      <div className="flex items-baseline gap-3 flex-wrap">
        <h2 className="sl-h2">{label}</h2>
        <span className="sl-mono break-all">{info.subject}</span>
      </div>
      <div className="flex items-center gap-2 text-xs text-vscode-desc">
        <Tag>{SCHEMA_TYPE_LABEL[info.schemaType]}</Tag>
        <span>v{info.version}</span>
        <span aria-hidden="true">·</span>
        <span>
          {t("schema.id")} {info.id}
        </span>
      </div>
      <CodeBlock
        title={t("topic.schema")}
        text={formatSchema(info.schema, info.schemaType)}
        maxHeight="60vh"
      />
    </div>
  );
}

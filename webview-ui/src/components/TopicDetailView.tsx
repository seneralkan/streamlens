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
import { Banner, Button, Card, MetaChip, TypeBadge } from "./ui";
import { ConfigEditor, type ConfigEditorItem } from "./ConfigEditor";

const SOURCE_LABEL_KEY: Record<TopicConfigEntry["source"], string> = {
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
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [overriddenOnly, setOverriddenOnly] = useState(false);
  const [configValid, setConfigValid] = useState(true);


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

  const configItems: ConfigEditorItem[] = useMemo(() => {
    if (!detail) {
      return [];
    }
    const catalogNames = new Set(detail.configs.map((c) => c.name));
    const catalog = detail.configs.map((c) => {
      const value = edits[c.name] ?? c.value ?? "";
      return {
        name: c.name,
        value,
        readOnly: c.isReadOnly,
        sensitive: c.isSensitive,
        marked: c.source !== "default",
        sourceLabel: t(SOURCE_LABEL_KEY[c.source]),
        changed: value !== (original[c.name] ?? ""),
      };
    });
    const extras = Object.entries(edits)
      .filter(([name]) => !catalogNames.has(name))
      .map(([name, value]) => ({ name, value, changed: true }));
    return [...catalog, ...extras];
  }, [detail, edits, original, t]);

  useEffect(() => {
    setEdits({});
    setConfigValid(true);
  }, [clusterId, topic]);

  // Resolve the topic's registry schema lazily once the topic detail is loaded.
  useEffect(() => {
    vscode.postMessage({
      command: "requestTopicSchema",
      payload: { clusterId, topic },
    });
  }, [clusterId, topic]);

  if (!detail || detail.name !== topic) {
    return (
      <div className="flex items-center gap-2 text-vscode-desc text-sm">
        <span className="inline-block w-3 h-3 rounded-full border-2 border-vscode-border border-t-vscode-accent animate-spin" />
        {t("topic.loading")}
      </div>
    );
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
    if (changes.length === 0 || !configValid) {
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

  const applyConfigItems = (next: ConfigEditorItem[]) => {
    const nextEdits: Record<string, string> = {};
    for (const item of next) {
      if (!item.name) {
        continue;
      }
      if (item.value !== (original[item.name] ?? "")) {
        nextEdits[item.name] = item.value;
      }
    }
    setEdits(nextEdits);
  };

  const replicationFactor = detail.partitions[0]?.replicas.length ?? 0;
  const anyUnderReplicated = detail.partitions.some(
    (p) => p.isr.length < p.replicas.length
  );
  const overriddenCount = detail.configs.filter(
    (c) => c.source !== "default"
  ).length;

  return (
    <div className="flex flex-col gap-6 max-w-4xl">
      {/* Hero header */}
      <header className="relative overflow-hidden rounded-xl border border-vscode-border-strong bg-vscode-surface-raised p-5">
        <span
          className="absolute left-0 top-0 h-full w-1.5"
          style={{
            backgroundColor: anyUnderReplicated
              ? "var(--vscode-errorForeground)"
              : "var(--vscode-charts-green)",
          }}
        />
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="shrink-0 w-11 h-11 rounded-lg flex items-center justify-center text-lg"
              style={{
                backgroundColor: "var(--vscode-badge-background)",
                color: "var(--vscode-badge-foreground)",
              }}
              aria-hidden="true"
            >
              {detail.isInternal ? "🔒" : "📮"}
            </span>
            <div className="min-w-0">
              <h1 className="text-xl font-semibold m-0 font-mono truncate">
                {detail.name}
              </h1>
              <div className="mt-1 flex items-center gap-2 flex-wrap">
                {detail.isInternal && (
                  <span className="text-[11px] uppercase tracking-wide px-2 py-0.5 rounded-full border border-vscode-border-subtle text-vscode-desc">
                    {t("topic.internal")}
                  </span>
                )}
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border"
                  style={{
                    borderColor: anyUnderReplicated
                      ? "var(--vscode-errorForeground)"
                      : "var(--vscode-charts-green)",
                    color: anyUnderReplicated
                      ? "var(--vscode-errorForeground)"
                      : "var(--vscode-charts-green)",
                  }}
                >
                  {anyUnderReplicated
                    ? `⚠ ${t("topic.underReplicated")}`
                    : `● ${t("topic.healthy")}`}
                </span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="secondary" onClick={refresh}>
              {t("common.refresh")}
            </Button>
            {!detail.isInternal && (
              <Button variant="secondary" onClick={remove}>
                {t("common.delete")}
              </Button>
            )}
          </div>
        </div>
      </header>

      {result && <Banner ok={result.ok}>{result.message}</Banner>}

      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card
          title={t("common.partition")}
          value={detail.partitions.length}
          icon="🧩"
          accent="var(--vscode-charts-blue)"
        />
        <Card
          title={t("createTopic.replicationFactor")}
          value={replicationFactor}
          icon="📑"
          accent="var(--vscode-charts-purple)"
        />
        <Card
          title={t("topic.totalMessages")}
          value={detail.totalMessages.toLocaleString()}
          icon="✉"
          accent="var(--vscode-charts-green)"
        />
        <Card
          title={t("topic.config")}
          value={detail.configs.length}
          icon="⚙"
          accent="var(--vscode-charts-yellow)"
        />
      </section>

      {/* Partition details */}
      <section className="rounded-xl border border-vscode-border-strong bg-vscode-surface-raised overflow-hidden">
        <div className="px-4 py-2.5 border-b border-vscode-border-subtle flex items-center justify-between">
          <h2 className="text-sm font-semibold m-0 text-vscode-heading-fg">
            {t("topic.partitionDetails")}
          </h2>
          <span className="text-[11px] text-vscode-desc">
            {detail.partitions.length}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-left text-vscode-desc bg-vscode-surface">
                <th className="py-2 px-4 font-medium">{t("common.partition")}</th>
                <th className="py-2 px-4 font-medium">{t("topic.leader")}</th>
                <th className="py-2 px-4 font-medium">{t("topic.replicas")}</th>
                <th className="py-2 px-4 font-medium">{t("topic.isr")}</th>
                <th className="py-2 px-4 font-medium">{t("topic.offline")}</th>
                <th className="py-2 px-4 font-medium text-right">
                  {t("topic.low")}
                </th>
                <th className="py-2 px-4 font-medium text-right">
                  {t("topic.high")}
                </th>
                <th className="py-2 px-4 font-medium text-right">
                  {t("topic.message")}
                </th>
              </tr>
            </thead>
            <tbody>
              {detail.partitions.map((p) => {
                const underReplicated = p.isr.length < p.replicas.length;
                return (
                  <tr
                    key={p.partition}
                    className="border-t border-vscode-border-subtle hover:bg-vscode-surface-hover transition-colors"
                  >
                    <td className="py-2 px-4 font-mono">{p.partition}</td>
                    <td className="py-2 px-4 font-mono">{p.leader}</td>
                    <td className="py-2 px-4 font-mono">
                      {p.replicas.join(", ")}
                    </td>
                    <td
                      className="py-2 px-4 font-mono"
                      style={
                        underReplicated
                          ? { color: "var(--vscode-errorForeground)" }
                          : undefined
                      }
                    >
                      {p.isr.join(", ")}
                      {underReplicated && " ⚠"}
                    </td>
                    <td className="py-2 px-4 font-mono">
                      {p.offlineReplicas.length
                        ? p.offlineReplicas.join(", ")
                        : "—"}
                    </td>
                    <td className="py-2 px-4 font-mono text-right">{p.low}</td>
                    <td className="py-2 px-4 font-mono text-right">{p.high}</td>
                    <td className="py-2 px-4 font-mono text-right">
                      {p.messageCount.toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Schema (from Schema Registry, TopicNameStrategy) */}
      <TopicSchemaSection schema={schema} />

      {/* Configuration */}
      <ConfigEditor
        items={configItems}
        onChange={applyConfigItems}
        filterable
        extraFilter={(item) => !overriddenOnly || Boolean(item.marked)}
        exportOptions={{ enabled: true, filename: `${topic}-configuration` }}
        markedTitle={t("topic.overridden")}
        onValidChange={setConfigValid}
        filterExtra={
          <label className="flex items-center gap-2 text-xs text-vscode-desc whitespace-nowrap">
            <input
              type="checkbox"
              checked={overriddenOnly}
              onChange={(e) => setOverriddenOnly(e.target.checked)}
            />
            {t("topic.overriddenOnly")}
          </label>
        }
        headerLeft={
          <>
            <h2 className="text-sm font-semibold m-0 text-vscode-heading-fg">
              {t("topic.configuration")}
            </h2>
            {overriddenCount > 0 && (
              <span
                className="text-[10px] font-medium px-1.5 py-0.5 rounded-full"
                style={{
                  backgroundColor: "var(--vscode-badge-background)",
                  color: "var(--vscode-badge-foreground)",
                }}
              >
                {overriddenCount} {t("topic.overridden")}
              </span>
            )}
          </>
        }
        headerRight={
          <>
            {changes.length > 0 && configValid && (
              <span className="text-xs text-vscode-desc">
                {t("topic.changesCount", { count: changes.length })}
              </span>
            )}
            <Button
              onClick={saveConfig}
              disabled={changes.length === 0 || !configValid}
            >
              {t("common.save")}
            </Button>
          </>
        }
        footer={
          changes.length > 0 && configValid ? (
            <p className="text-[11px] text-vscode-desc m-0 px-4 py-2 border-t border-vscode-border-subtle">
              {t("topic.changedKeysApplied", {
                keys: changes.map((c) => c.name).join(", "),
              })}
            </p>
          ) : null
        }
      />
    </div>
  );
}

/** Shows the topic's key/value schemas resolved from the Schema Registry. */
function TopicSchemaSection({ schema }: { schema?: TopicSchemas }) {
  const t = useT();

  const body = () => {
    if (!schema) {
      return (
        <p className="text-vscode-desc text-sm m-0 px-4 py-4">
          {t("topic.schemaLoading")}
        </p>
      );
    }
    if (!schema.registryConfigured) {
      return (
        <p className="text-vscode-desc text-sm m-0 px-4 py-4">
          {t("topic.schemaNotConfigured")}
        </p>
      );
    }
    if (schema.error) {
      return (
        <p
          className="text-sm m-0 px-4 py-4"
          style={{ color: "var(--vscode-errorForeground)" }}
        >
          {t("topic.schemaError", { error: schema.error })}
        </p>
      );
    }
    if (!schema.key && !schema.value) {
      return (
        <p className="text-vscode-desc text-sm m-0 px-4 py-4">
          {t("topic.schemaNone")}
        </p>
      );
    }
    return (
      <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
        {schema.key && (
          <SchemaSubjectBlock label={t("topic.schemaKey")} info={schema.key} />
        )}
        {schema.value && (
          <SchemaSubjectBlock
            label={t("topic.schemaValue")}
            info={schema.value}
          />
        )}
      </div>
    );
  };

  return (
    <section className="rounded-xl border border-vscode-border-strong bg-vscode-surface-raised overflow-hidden">
      <div className="px-4 py-2.5 border-b border-vscode-border-subtle">
        <h2 className="text-sm font-semibold m-0 text-vscode-heading-fg">
          {t("topic.schema")}
        </h2>
      </div>
      {body()}
    </section>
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
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs font-semibold text-vscode-heading-fg">
          {label}
        </span>
        <TypeBadge>{SCHEMA_TYPE_LABEL[info.schemaType]}</TypeBadge>
        <MetaChip label={t("schema.id")} value={info.id} />
        <MetaChip label={t("schema.version")} value={`v${info.version}`} />
      </div>
      <span className="text-[11px] text-vscode-desc font-mono break-all">
        {info.subject}
      </span>
      <pre className="text-xs font-mono bg-vscode-surface border border-vscode-border-subtle rounded-md p-2.5 m-0 whitespace-pre-wrap break-all max-h-64 overflow-auto">
        {formatSchema(info.schema, info.schemaType)}
      </pre>
    </div>
  );
}


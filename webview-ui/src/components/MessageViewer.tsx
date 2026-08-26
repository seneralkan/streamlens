import { useEffect, useMemo, useRef, useState } from "react";
import type {
  ConsumedMessage,
  ConsumeOptions,
  ConsumePosition,
  ConsumeStatus,
  DeserializerId,
} from "../../../shared/message";
import { DESERIALIZER_LABELS } from "../../../shared/message";
import type { TopicSchemas } from "../../../shared/schema";
import { SCHEMA_TYPE_LABEL } from "../../../shared/schema";
import { vscode } from "../vscode";
import { useT } from "../i18n";
import {
  Button,
  FieldBlock,
  MetaChip,
  ResizeHandle,
  Section,
  Select,
  TextInput,
  TypeBadge,
  useResizableWidth,
} from "./ui";

type PositionType = ConsumePosition["type"];

const DESERIALIZER_IDS: DeserializerId[] = [
  "auto",
  "string",
  "json",
  "hex",
  "base64",
  "avro",
  "protobuf",
  "schema-registry",
];

const ROW_HEIGHT = 34;
const OVERSCAN = 8;

function schemaNeeded(id: DeserializerId): boolean {
  return id === "avro" || id === "protobuf";
}

/** Per-column text filters for the data table. */
interface ColumnFilters {
  topic: string;
  key: string;
  value: string;
  partition: string;
  offset: string;
}

const EMPTY_FILTERS: ColumnFilters = {
  topic: "",
  key: "",
  value: "",
  partition: "",
  offset: "",
};

export default function MessageViewer({
  clusterId,
  topic,
  messages,
  status,
  bufferLimit,
  schema,
  onStart,
  onStop,
  onClear,
  onBufferLimitChange,
}: {
  clusterId: string;
  topic: string;
  messages: ConsumedMessage[];
  status?: ConsumeStatus;
  bufferLimit: number;
  schema?: TopicSchemas;
  onStart: (options: ConsumeOptions) => void;
  onStop: () => void;
  onClear: () => void;
  onBufferLimitChange: (limit: number) => void;
}) {
  const t = useT();
  const [keyDeserializer, setKeyDeserializer] =
    useState<DeserializerId>("string");
  const [valueDeserializer, setValueDeserializer] =
    useState<DeserializerId>("json");
  const [positionType, setPositionType] = useState<PositionType>("latest");
  const [offsetValue, setOffsetValue] = useState("0");
  const [timestampValue, setTimestampValue] = useState("");
  const [limit, setLimit] = useState("");
  const [partition, setPartition] = useState("");
  const [valueSchema, setValueSchema] = useState("");
  const [keySchema, setKeySchema] = useState("");
  const [valueProtoType, setValueProtoType] = useState("");
  const [keyProtoType, setKeyProtoType] = useState("");

  const [maxWait, setMaxWait] = useState("500");
  const [maxBytes, setMaxBytes] = useState("10485760");
  const [maxPartitionBytes, setMaxPartitionBytes] = useState("1048576");
  const { width: sidebarWidth, separatorProps } = useResizableWidth(300);

  const [filters, setFilters] = useState<ColumnFilters>(EMPTY_FILTERS);
  const [selected, setSelected] = useState<ConsumedMessage | undefined>();

  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(480);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Track session timing for the stats bar.
  const [startedAt, setStartedAt] = useState<number | undefined>();
  const [now, setNow] = useState(Date.now());
  const running = status?.state === "running" || status?.state === "starting";

  // Fetch the topic's registry schema once so the UI can show it and default
  // to registry-aware decoding.
  useEffect(() => {
    vscode.postMessage({
      command: "requestTopicSchema",
      payload: { clusterId, topic },
    });
  }, [clusterId, topic]);

  // When the topic has a registry schema, default to "schema-registry" decoding
  // (before any consume) so framed Avro/JSON parses instead of erroring. Key and
  // value are tracked independently so a schema added later is picked up on the
  // next schema refresh.
  const valueAutoRef = useRef(false);
  const keyAutoRef = useRef(false);
  useEffect(() => {
    if (!schema?.registryConfigured) {
      return;
    }
    if (schema.value && !valueAutoRef.current) {
      valueAutoRef.current = true;
      setValueDeserializer("schema-registry");
    }
    if (schema.key && !keyAutoRef.current) {
      keyAutoRef.current = true;
      setKeyDeserializer("schema-registry");
    }
  }, [schema]);

  useEffect(() => {
    if (status?.state === "starting" || status?.state === "running") {
      setStartedAt((prev) => prev ?? Date.now());
    }
    if (status?.state === "stopped" || status?.state === "error") {
      // keep startedAt for elapsed display
    }
  }, [status?.state]);

  useEffect(() => {
    if (!running) {
      return;
    }
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [running]);

  const filtered = useMemo(
    () => applyColumnFilters(messages, topic, filters),
    [messages, topic, filters]
  );

  const start = () => {
    const position = buildPosition(positionType, offsetValue, timestampValue);
    const options: ConsumeOptions = {
      clusterId,
      topic,
      keyDeserializer,
      valueDeserializer,
      position,
      partition: partition.trim() === "" ? undefined : Number(partition),
      maxMessages: bufferLimit,
      limit: limit.trim() === "" ? undefined : Math.max(1, Number(limit)),
      valueSchema: schemaNeeded(valueDeserializer) ? valueSchema : undefined,
      keySchema: schemaNeeded(keyDeserializer) ? keySchema : undefined,
      valueProtoType:
        valueDeserializer === "protobuf" ? valueProtoType : undefined,
      keyProtoType: keyDeserializer === "protobuf" ? keyProtoType : undefined,
      advanced: {
        maxWaitTimeInMs: numOrUndef(maxWait),
        maxBytes: numOrUndef(maxBytes),
        maxBytesPerPartition: numOrUndef(maxPartitionBytes),
      },
    };
    setStartedAt(Date.now());
    setNow(Date.now());
    onClear();
    onStart(options);
  };

  // Virtualization window.
  const total = filtered.length;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(viewportH / ROW_HEIGHT) + OVERSCAN * 2;
  const endIndex = Math.min(total, startIndex + visibleCount);
  const visible = filtered.slice(startIndex, endIndex);

  // Stats.
  const totalBytes = useMemo(
    () => messages.reduce((sum, m) => sum + m.size, 0),
    [messages]
  );
  const elapsedMs = startedAt ? Math.max(0, now - startedAt) : 0;
  const received = status?.received ?? messages.length;
  const rate = elapsedMs > 0 ? (received / (elapsedMs / 1000)).toFixed(1) : "0";

  return (
    <div className="flex flex-col h-full min-h-0">
      <header className="flex items-center justify-between px-4 py-2.5 border-b border-vscode-border">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-sm font-semibold m-0 font-mono truncate">
            {topic}
          </h1>
          <StatusPill status={status} />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() =>
              vscode.postMessage({
                command: "requestTopicSchema",
                payload: { clusterId, topic },
              })
            }
            title={t("producer.refreshSchema")}
            className="text-vscode-desc hover:text-vscode-fg p-1 rounded"
            aria-label={t("producer.refreshSchema")}
          >
            ↻
          </button>
          <button
            onClick={onClear}
            title={t("common.clear")}
            className="text-vscode-desc hover:text-vscode-fg p-1 rounded"
            aria-label={t("common.clear")}
          >
            🗑
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Configuration panel (resizable width) */}
        <aside
          style={{ width: sidebarWidth }}
          className="shrink-0 border-r border-vscode-border flex flex-col min-h-0"
        >
          <div className="px-3 py-2.5 border-b border-vscode-border-subtle shrink-0">
            <SectionTitle>{t("common.configuration")}</SectionTitle>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-3">
            {schema?.registryConfigured && (schema.key || schema.value) && (
              <SchemaHint schema={schema} />
            )}
            <Section dense title={t("common.key")}>
              <div className="flex flex-col gap-2">
                <LabeledSelect
                  label={t("common.type")}
                  value={keyDeserializer}
                  onChange={(v) => setKeyDeserializer(v as DeserializerId)}
                  disabled={running}
                  options={DESERIALIZER_IDS.map((id) => ({
                    value: id,
                    label: DESERIALIZER_LABELS[id],
                  }))}
                />
                {schemaNeeded(keyDeserializer) && (
                  <SchemaInputs
                    kind={keyDeserializer}
                    schema={keySchema}
                    onSchema={setKeySchema}
                    protoType={keyProtoType}
                    onProtoType={setKeyProtoType}
                    disabled={running}
                  />
                )}
              </div>
            </Section>

            <Section dense title={t("common.value")}>
              <div className="flex flex-col gap-2">
                <LabeledSelect
                  label={t("common.type")}
                  value={valueDeserializer}
                  onChange={(v) => setValueDeserializer(v as DeserializerId)}
                  disabled={running}
                  options={DESERIALIZER_IDS.map((id) => ({
                    value: id,
                    label: DESERIALIZER_LABELS[id],
                  }))}
                />
                {schemaNeeded(valueDeserializer) && (
                  <SchemaInputs
                    kind={valueDeserializer}
                    schema={valueSchema}
                    onSchema={setValueSchema}
                    protoType={valueProtoType}
                    onProtoType={setValueProtoType}
                    disabled={running}
                  />
                )}
              </div>
            </Section>

            <Section dense title={t("consumer.rangeAndFilters")}>
              <div className="flex flex-col gap-2">
                <LabeledSelect
                  label={t("consumer.startFrom")}
                  value={positionType}
                  onChange={(v) => setPositionType(v as PositionType)}
                  disabled={running}
                  options={[
                    { value: "latest", label: t("consumer.position.latest") },
                    {
                      value: "earliest",
                      label: t("consumer.position.earliest"),
                    },
                    { value: "offset", label: t("common.offset") },
                    { value: "timestamp", label: t("common.timestamp") },
                  ]}
                />
                {positionType === "offset" && (
                  <LabeledInput
                    label={t("common.offset")}
                    type="number"
                    value={offsetValue}
                    onChange={setOffsetValue}
                    disabled={running}
                  />
                )}
                {positionType === "timestamp" && (
                  <LabeledInput
                    label={t("consumer.time")}
                    type="datetime-local"
                    value={timestampValue}
                    onChange={setTimestampValue}
                    disabled={running}
                  />
                )}
                <LabeledInput
                  label={t("consumer.limit")}
                  type="number"
                  value={limit}
                  onChange={setLimit}
                  disabled={running}
                  placeholder={t("common.none")}
                />
              </div>
            </Section>

            <Section dense defaultOpen={false} title={t("consumer.other")}>
              <div className="flex flex-col gap-3">
                <LabeledInput
                  label={t("consumer.partitions")}
                  type="number"
                  value={partition}
                  onChange={setPartition}
                  disabled={running}
                  placeholder={t("common.all")}
                />
                <LabeledInput
                  label={t("consumer.bufferMaxMessages")}
                  type="number"
                  value={String(bufferLimit)}
                  onChange={(v) => onBufferLimitChange(Math.max(1, Number(v)))}
                />
              </div>
            </Section>

            <Section
              dense
              defaultOpen={false}
              title={t("consumer.advancedSettings")}
            >
              <div className="flex flex-col gap-3">
                <LabeledInput
                  label="fetch.max.wait.ms"
                  type="number"
                  value={maxWait}
                  onChange={setMaxWait}
                  disabled={running}
                />
                <LabeledInput
                  label="fetch.max.bytes"
                  type="number"
                  value={maxBytes}
                  onChange={setMaxBytes}
                  disabled={running}
                />
                <LabeledInput
                  label="max.partition.fetch.bytes"
                  type="number"
                  value={maxPartitionBytes}
                  onChange={setMaxPartitionBytes}
                  disabled={running}
                />
              </div>
            </Section>
          </div>

          <div className="p-3 border-t border-vscode-border-subtle shrink-0">
            {running ? (
              <Button variant="secondary" onClick={onStop}>
                ◼ {t("common.stop")}
              </Button>
            ) : (
              <Button onClick={start}>▶ {t("consumer.startConsuming")}</Button>
            )}
          </div>
        </aside>
        <ResizeHandle {...separatorProps} />

        {/* Data panel */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col">
          <div className="px-4 py-2.5 border-b border-vscode-border flex items-center justify-between">
            <SectionTitle>{t("common.data")}</SectionTitle>
            <span className="text-[11px] text-vscode-desc">
              {t("consumer.filteredRows", {
                filtered: filtered.length.toLocaleString(),
                total: messages.length.toLocaleString(),
              })}
            </span>
          </div>

          {/* Column headers + per-column filters */}
          <div className="text-xs border-b border-vscode-border">
            <div className="grid grid-cols-[1.5fr_1.3fr_1.3fr_2.5fr_70px_90px] gap-2 px-3 py-1.5 text-vscode-desc font-medium">
              <span>{t("common.topic")}</span>
              <span>{t("common.timestamp")}</span>
              <span>{t("common.key")}</span>
              <span>{t("common.value")}</span>
              <span>{t("common.partition")}</span>
              <span>{t("common.offset")}</span>
            </div>
            <div className="grid grid-cols-[1.5fr_1.3fr_1.3fr_2.5fr_70px_90px] gap-2 px-3 pb-1.5">
              <ColFilter
                value={filters.topic}
                onChange={(v) => setFilters((f) => ({ ...f, topic: v }))}
              />
              <span />
              <ColFilter
                value={filters.key}
                onChange={(v) => setFilters((f) => ({ ...f, key: v }))}
              />
              <ColFilter
                value={filters.value}
                onChange={(v) => setFilters((f) => ({ ...f, value: v }))}
              />
              <ColFilter
                value={filters.partition}
                onChange={(v) => setFilters((f) => ({ ...f, partition: v }))}
              />
              <ColFilter
                value={filters.offset}
                onChange={(v) => setFilters((f) => ({ ...f, offset: v }))}
              />
            </div>
          </div>

          {/* Virtualized rows */}
          <div
            ref={scrollRef}
            onScroll={(e) => {
              setScrollTop(e.currentTarget.scrollTop);
              setViewportH(e.currentTarget.clientHeight);
            }}
            className="flex-1 min-h-0 overflow-y-auto"
          >
            {total === 0 ? (
              <div className="text-vscode-desc text-sm p-8 text-center">
                {t("consumer.empty")}
              </div>
            ) : (
              <div style={{ height: total * ROW_HEIGHT, position: "relative" }}>
                {visible.map((m, i) => {
                  const index = startIndex + i;
                  const isSel =
                    selected?.offset === m.offset &&
                    selected?.partition === m.partition;
                  return (
                    <div
                      key={`${m.partition}-${m.offset}-${index}`}
                      onClick={() => setSelected(m)}
                      className={`grid grid-cols-[1.5fr_1.3fr_1.3fr_2.5fr_70px_90px] gap-2 px-3 items-center text-xs font-mono cursor-pointer border-b border-vscode-border/40 ${
                        isSel
                          ? "bg-vscode-list-hover"
                          : "hover:bg-vscode-list-hover/60"
                      }`}
                      style={{
                        position: "absolute",
                        top: index * ROW_HEIGHT,
                        height: ROW_HEIGHT,
                        left: 0,
                        right: 0,
                      }}
                    >
                      <span className="truncate">{topic}</span>
                      <span className="truncate text-vscode-desc">
                        {formatTs(m.timestamp)}
                      </span>
                      <span className="truncate">{preview(m.key.text)}</span>
                      <span className="truncate">{preview(m.value.text)}</span>
                      <span className="truncate">{m.partition}</span>
                      <span className="truncate">{m.offset}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Detail drawer */}
          {selected && (
            <MessageDetail
              message={selected}
              onClose={() => setSelected(undefined)}
            />
          )}

          {/* Stats bar */}
          <div className="px-4 py-1.5 border-t border-vscode-border text-[11px] text-vscode-desc flex items-center gap-4 font-mono">
            <span>
              {t("consumer.stats.records", {
                count: received.toLocaleString(),
              })}
            </span>
            <span>
              {t("consumer.stats.recordsSize", {
                size: formatBytes(totalBytes),
              })}
            </span>
            <span>{t("consumer.stats.recordsPerSecond", { rate })}</span>
            <span>
              {t("common.elapsed", { elapsed: formatElapsed(elapsedMs) })}
            </span>
            {status?.error && (
              <span style={{ color: "var(--vscode-errorForeground)" }}>
                {status.error}
              </span>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-sm font-semibold m-0 text-vscode-fg">{children}</h2>
  );
}

/** Compact banner showing the topic's registry schema (key/value type + subject). */
function SchemaHint({ schema }: { schema: TopicSchemas }) {
  const t = useT();
  const rows: { label: string; type: string; subject: string }[] = [];
  if (schema.key) {
    rows.push({
      label: t("topic.schemaKey"),
      type: SCHEMA_TYPE_LABEL[schema.key.schemaType],
      subject: schema.key.subject,
    });
  }
  if (schema.value) {
    rows.push({
      label: t("topic.schemaValue"),
      type: SCHEMA_TYPE_LABEL[schema.value.schemaType],
      subject: schema.value.subject,
    });
  }
  return (
    <div className="rounded-lg border border-vscode-border-strong bg-vscode-surface-raised p-3 flex flex-col gap-1.5">
      <span className="text-[11px] uppercase tracking-wide text-vscode-desc font-medium">
        {t("topic.schema")}
      </span>
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-vscode-fg w-10">{r.label}</span>
          <TypeBadge>{r.type}</TypeBadge>
          <span className="text-[11px] text-vscode-desc font-mono break-all">
            {r.subject}
          </span>
        </div>
      ))}
    </div>
  );
}

function LabeledSelect({
  label,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  disabled?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-vscode-desc">{label}</span>
      <Select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </label>
  );
}

function LabeledInput({
  label,
  value,
  onChange,
  type = "text",
  disabled,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  disabled?: boolean;
  placeholder?: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-vscode-desc break-all">{label}</span>
      <TextInput
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        placeholder={placeholder}
      />
    </label>
  );
}

function SchemaInputs({
  kind,
  schema,
  onSchema,
  protoType,
  onProtoType,
  disabled,
}: {
  kind: DeserializerId;
  schema: string;
  onSchema: (v: string) => void;
  protoType: string;
  onProtoType: (v: string) => void;
  disabled: boolean;
}) {
  const t = useT();

  return (
    <div className="flex flex-col gap-2">
      <textarea
        value={schema}
        onChange={(e) => onSchema(e.target.value)}
        disabled={disabled}
        placeholder={
          kind === "avro"
            ? t("consumer.avroSchemaPlaceholder")
            : t("consumer.protobufSchemaPlaceholder")
        }
        className="bg-vscode-input-bg text-vscode-input-fg border border-vscode-input-border rounded px-2 py-1 text-xs font-mono resize-y min-h-[70px] outline-none focus:border-vscode-accent"
      />
      {kind === "protobuf" && (
        <TextInput
          value={protoType}
          onChange={(e) => onProtoType(e.target.value)}
          disabled={disabled}
          placeholder={t("consumer.protoTypePlaceholder")}
          className="font-mono"
        />
      )}
    </div>
  );
}

function ColFilter({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="🔍"
      className="bg-vscode-input-bg text-vscode-input-fg border border-vscode-input-border rounded px-2 py-0.5 text-[11px] outline-none focus:border-vscode-accent w-full"
    />
  );
}

function MessageDetail({
  message,
  onClose,
}: {
  message: ConsumedMessage;
  onClose: () => void;
}) {
  const t = useT();

  return (
    <div className="border-t border-vscode-border-strong bg-vscode-surface-raised max-h-[45%] overflow-auto flex flex-col">
      <div className="flex items-center justify-between px-4 py-2 border-b border-vscode-border-subtle bg-vscode-surface-raised sticky top-0 z-10">
        <div className="flex items-center gap-2 flex-wrap">
          <MetaChip
            label={t("common.partition")}
            value={message.partition}
          />
          <MetaChip label={t("common.offset")} value={message.offset} />
          <MetaChip
            label="ts"
            value={new Date(Number(message.timestamp)).toLocaleString()}
          />
          <MetaChip label="size" value={`${message.size} B`} />
        </div>
        <button
          onClick={onClose}
          className="text-vscode-desc hover:text-vscode-fg w-6 h-6 flex items-center justify-center rounded hover:bg-vscode-surface-hover"
          aria-label={t("common.close")}
        >
          ✕
        </button>
      </div>
      <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
        <FieldBlock
          title={t("common.key")}
          format={message.key.format}
          text={message.key.text}
          error={message.key.error}
        />
        <FieldBlock
          title={t("common.value")}
          format={message.value.format}
          text={message.value.text}
          error={message.value.error}
        />
        {message.headers.length > 0 && (
          <div className="flex flex-col gap-1.5 lg:col-span-2">
            <span className="text-xs font-semibold text-vscode-heading-fg">
              {t("producer.headers")}
            </span>
            <div className="flex flex-col divide-y divide-vscode-border-subtle rounded-md border border-vscode-border-subtle bg-vscode-surface overflow-hidden">
              {message.headers.map((h, i) => (
                <div
                  key={i}
                  className="grid grid-cols-[minmax(110px,1fr)_2fr] gap-2 px-3 py-1.5 text-xs font-mono break-all"
                >
                  <span className="text-vscode-fg font-semibold">
                    {h.key || "—"}
                  </span>
                  <span className="text-vscode-desc">{h.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function StatusPill({ status }: { status?: ConsumeStatus }) {
  const t = useT();
  const state = status?.state ?? "idle";
  const color =
    state === "running"
      ? "var(--vscode-charts-green)"
      : state === "error"
      ? "var(--vscode-errorForeground)"
      : state === "starting"
      ? "var(--vscode-charts-yellow)"
      : "var(--vscode-descriptionForeground)";
  const label =
    state === "running"
      ? t("consumer.status.running")
      : state === "starting"
      ? t("consumer.status.starting")
      : state === "stopped"
      ? t("status.stopped")
      : state === "error"
      ? t("status.error")
      : t("status.ready");
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full border"
      style={{ borderColor: color, color }}
    >
      <span
        className="w-1.5 h-1.5 rounded-full"
        style={{ backgroundColor: color }}
      />
      {label}
    </span>
  );
}

function preview(text: string | null): string {
  if (text === null) {
    return "null";
  }
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > 300 ? oneLine.slice(0, 300) + "…" : oneLine;
}

function formatTs(ts: string): string {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) {
    return "—";
  }
  return new Date(n).toLocaleString();
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatElapsed(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}m ${rem}s` : `${rem}s`;
}

function numOrUndef(v: string): number | undefined {
  const n = Number(v);
  return v.trim() === "" || !Number.isFinite(n) ? undefined : n;
}

function applyColumnFilters(
  messages: ConsumedMessage[],
  topic: string,
  filters: ColumnFilters
): ConsumedMessage[] {
  const active = Object.values(filters).some((v) => v.trim() !== "");
  if (!active) {
    return messages;
  }
  const t = filters.topic.toLowerCase();
  const k = filters.key.toLowerCase();
  const v = filters.value.toLowerCase();
  const p = filters.partition.trim();
  const o = filters.offset.trim();
  return messages.filter((m) => {
    if (t && !topic.toLowerCase().includes(t)) {
      return false;
    }
    if (k && !(m.key.text ?? "").toLowerCase().includes(k)) {
      return false;
    }
    if (v && !(m.value.text ?? "").toLowerCase().includes(v)) {
      return false;
    }
    if (p && !String(m.partition).includes(p)) {
      return false;
    }
    if (o && !m.offset.includes(o)) {
      return false;
    }
    return true;
  });
}

function buildPosition(
  type: PositionType,
  offsetValue: string,
  timestampValue: string
): ConsumePosition {
  switch (type) {
    case "offset":
      return { type: "offset", offset: offsetValue || "0" };
    case "timestamp":
      return {
        type: "timestamp",
        timestamp: timestampValue
          ? new Date(timestampValue).getTime()
          : Date.now(),
      };
    case "earliest":
      return { type: "earliest" };
    case "latest":
    default:
      return { type: "latest" };
  }
}

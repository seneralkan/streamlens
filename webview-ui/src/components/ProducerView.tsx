import { useEffect, useMemo, useRef, useState } from "react";
import type {
  AckLevel,
  CompressionId,
  DeserializerId,
  ProducedRecord,
  ProduceHeader,
  ProduceMode,
  ProduceOptions,
  ProducerPreset,
  ProduceStatus,
} from "../../../shared/message";
import { DESERIALIZER_LABELS } from "../../../shared/message";
import type { SchemaVersionInfo, TopicSchemas } from "../../../shared/schema";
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

const SERIALIZER_IDS: DeserializerId[] = [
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

/**
 * Builds an editable JSON skeleton from an Avro or JSON schema so the producer
 * can pre-fill schema-conformant fields for the user to edit.
 */
function buildSkeleton(info: SchemaVersionInfo): string {
  try {
    const parsed = JSON.parse(info.schema);
    const sample =
      info.schemaType === "JSON"
        ? sampleFromJsonSchema(parsed)
        : sampleFromAvro(parsed);
    return JSON.stringify(sample, null, 2);
  } catch {
    return "{}";
  }
}

function sampleFromAvro(schema: unknown): unknown {
  if (typeof schema === "string") {
    return primitiveSample(schema);
  }
  if (Array.isArray(schema)) {
    // union — pick the first non-null branch
    const branch = schema.find((s) => s !== "null") ?? "null";
    return branch === "null" ? null : sampleFromAvro(branch);
  }
  if (schema && typeof schema === "object") {
    const s = schema as Record<string, unknown>;
    switch (s.type) {
      case "record":
        return Object.fromEntries(
          ((s.fields as { name: string; type: unknown }[]) ?? []).map((f) => [
            f.name,
            sampleFromAvro(f.type),
          ])
        );
      case "array":
        return [sampleFromAvro(s.items)];
      case "map":
        return { key: sampleFromAvro(s.values) };
      case "enum":
        return (s.symbols as string[])?.[0] ?? "";
      default:
        return primitiveSample(String(s.type));
    }
  }
  return null;
}

function primitiveSample(type: string): unknown {
  switch (type) {
    case "long":
    case "int":
      return 0;
    case "double":
    case "float":
      return 0.0;
    case "boolean":
      return false;
    case "null":
      return null;
    default:
      return "";
  }
}

function sampleFromJsonSchema(schema: unknown): unknown {
  if (!schema || typeof schema !== "object") {
    return null;
  }
  const s = schema as Record<string, unknown>;
  const type = Array.isArray(s.type) ? s.type[0] : s.type;
  switch (type) {
    case "object": {
      const props = (s.properties as Record<string, unknown>) ?? {};
      return Object.fromEntries(
        Object.entries(props).map(([k, v]) => [k, sampleFromJsonSchema(v)])
      );
    }
    case "array":
      return [sampleFromJsonSchema(s.items)];
    case "integer":
    case "number":
      return 0;
    case "boolean":
      return false;
    case "null":
      return null;
    default:
      return "";
  }
}

/**
 * Parses a JSON object of headers into produce header pairs. Primitive values
 * become their string form; object/array values are sent as JSON strings.
 */
function parseJsonHeaders(
  text: string
): { headers: ProduceHeader[] } | { error: true } {
  const trimmed = text.trim();
  if (trimmed === "") {
    return { headers: [] };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { error: true };
  }
  if (
    parsed === null ||
    typeof parsed !== "object" ||
    Array.isArray(parsed)
  ) {
    return { error: true };
  }
  const headers: ProduceHeader[] = Object.entries(
    parsed as Record<string, unknown>
  ).map(([key, value]) => ({
    key,
    value:
      typeof value === "string" ? value : JSON.stringify(value),
  }));
  return { headers };
}

interface ColumnFilters {
  topic: string;
  key: string;
  value: string;
  partition: string;
}

const EMPTY_FILTERS: ColumnFilters = {
  topic: "",
  key: "",
  value: "",
  partition: "",
};

export default function ProducerView({
  clusterId,
  topic,
  records,
  status,
  schema,
  presets,
  onProduce,
  onStop,
  onClear,
  onSavePreset,
  onDeletePreset,
}: {
  clusterId: string;
  topic: string;
  records: ProducedRecord[];
  status?: ProduceStatus;
  schema?: TopicSchemas;
  presets: ProducerPreset[];
  onProduce: (options: ProduceOptions) => void;
  onStop: () => void;
  onClear: () => void;
  onSavePreset: (preset: ProducerPreset) => void;
  onDeletePreset: (id: string) => void;
}) {
  const t = useT();
  const [keySerializer, setKeySerializer] = useState<DeserializerId>("string");
  const [valueSerializer, setValueSerializer] =
    useState<DeserializerId>("json");
  const [keyText, setKeyText] = useState("");
  const [valueText, setValueText] = useState("");
  const [keySchema, setKeySchema] = useState("");
  const [valueSchema, setValueSchema] = useState("");
  const [keyProtoType, setKeyProtoType] = useState("");
  const [valueProtoType, setValueProtoType] = useState("");

  const [headers, setHeaders] = useState<ProduceHeader[]>([]);
  const [headersMode, setHeadersMode] = useState<"pairs" | "json">("pairs");
  const [headersJson, setHeadersJson] = useState("");
  const [headersError, setHeadersError] = useState<string | undefined>();

  // Client-side validation error (e.g. producing to a schema'd topic without
  // Schema Registry serialization). Shown in the prominent error banner.
  const [validationError, setValidationError] = useState<string | undefined>();
  const [errorDismissed, setErrorDismissed] = useState(false);

  const [recordsAtATime, setRecordsAtATime] = useState(1);
  const [randomKeys, setRandomKeys] = useState(false);
  const [randomValues, setRandomValues] = useState(false);
  const [mode, setMode] = useState<ProduceMode>("manual");

  const [partition, setPartition] = useState("");
  const [compression, setCompression] = useState<CompressionId>("none");
  const [idempotent, setIdempotent] = useState(false);
  const [acks, setAcks] = useState<AckLevel>("all");
  // Idempotent producers require acks=all; reflect (and lock) that in the UI.
  const effectiveAcks: AckLevel = idempotent ? "all" : acks;
  const { width: sidebarWidth, separatorProps } = useResizableWidth(320);

  const [filters, setFilters] = useState<ColumnFilters>(EMPTY_FILTERS);
  const [selected, setSelected] = useState<ProducedRecord | undefined>();
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(480);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Preset UI: selected preset in the dropdown, and the inline save-name input.
  const [selectedPresetId, setSelectedPresetId] = useState("");
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetName, setPresetName] = useState("");

  const [startedAt, setStartedAt] = useState<number | undefined>();
  const [now, setNow] = useState(Date.now());
  const running = status?.state === "running";

  useEffect(() => {
    if (!running) {
      return;
    }
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [running]);

  // Fetch the topic's registry schema so the producer can encode against it.
  useEffect(() => {
    vscode.postMessage({
      command: "requestTopicSchema",
      payload: { clusterId, topic },
    });
    vscode.postMessage({
      command: "requestPresets",
      payload: { clusterId, topic },
    });
    // Reset transient validation errors when the target topic changes.
    setValidationError(undefined);
  }, [clusterId, topic]);

  // When the topic has a registry schema, default to "schema-registry"
  // serialization and pre-fill schema-conformant JSON skeletons. Key and value
  // are tracked independently so a schema added later (e.g. a key schema
  // registered after the value) is picked up on the next schema refresh.
  const valueAutoRef = useRef(false);
  const keyAutoRef = useRef(false);
  useEffect(() => {
    if (!schema?.registryConfigured) {
      return;
    }
    if (schema.value && !valueAutoRef.current) {
      valueAutoRef.current = true;
      setValueSerializer("schema-registry");
      setValueText((prev) => (prev.trim() === "" ? buildSkeleton(schema.value!) : prev));
    }
    if (schema.key && !keyAutoRef.current) {
      keyAutoRef.current = true;
      setKeySerializer("schema-registry");
      setKeyText((prev) => (prev.trim() === "" ? buildSkeleton(schema.key!) : prev));
    }
  }, [schema]);

  const filtered = useMemo(
    () => applyColumnFilters(records, topic, filters),
    [records, topic, filters]
  );

  const produce = () => {
    // Schema enforcement: a topic with a registered schema must be produced
    // through Schema Registry serialization, otherwise the written bytes won't
    // conform to the schema and downstream consumers will fail to decode.
    if (schema?.registryConfigured) {
      if (schema.value && valueSerializer !== "schema-registry") {
        setValidationError(t("producer.schemaRequiredValue"));
        return;
      }
      if (schema.key && keySerializer !== "schema-registry") {
        setValidationError(t("producer.schemaRequiredKey"));
        return;
      }
    }
    setValidationError(undefined);

    let builtHeaders: ProduceHeader[];
    if (headersMode === "json") {
      const parsed = parseJsonHeaders(headersJson);
      if ("error" in parsed) {
        setHeadersError(t("producer.headersJsonError"));
        return;
      }
      builtHeaders = parsed.headers;
    } else {
      builtHeaders = headers.filter((h) => h.key.trim() !== "");
    }
    setHeadersError(undefined);

    const options: ProduceOptions = {
      clusterId,
      topic,
      keySerializer,
      valueSerializer,
      key: keyText,
      value: valueText,
      headers: builtHeaders,
      recordsAtATime: Math.max(1, recordsAtATime),
      generateRandomKeys: randomKeys,
      generateRandomValues: randomValues,
      mode,
      partition: partition.trim() === "" ? undefined : Number(partition),
      compression,
      idempotent,
      acks: effectiveAcks,
      keySchema: schemaNeeded(keySerializer) ? keySchema : undefined,
      valueSchema: schemaNeeded(valueSerializer) ? valueSchema : undefined,
      keyProtoType: keySerializer === "protobuf" ? keyProtoType : undefined,
      valueProtoType:
        valueSerializer === "protobuf" ? valueProtoType : undefined,
    };
    setStartedAt(Date.now());
    setNow(Date.now());
    onProduce(options);
  };

  /** Captures the current editable "event" fields as a named preset. */
  const saveCurrentPreset = () => {
    const name = presetName.trim();
    if (name === "") {
      return;
    }
    const preset: ProducerPreset = {
      id:
        (globalThis.crypto?.randomUUID?.() ??
          `preset-${Date.now()}-${Math.floor(Math.random() * 1e6)}`),
      name,
      createdAt: Date.now(),
      keySerializer,
      valueSerializer,
      key: keyText,
      value: valueText,
      headers: headers.filter((h) => h.key.trim() !== ""),
      headersMode,
      headersJson,
      partition,
      compression,
      acks: effectiveAcks,
      keySchema: keySchema || undefined,
      valueSchema: valueSchema || undefined,
      keyProtoType: keyProtoType || undefined,
      valueProtoType: valueProtoType || undefined,
    };
    onSavePreset(preset);
    setSavingPreset(false);
    setPresetName("");
  };

  /** Loads a preset's fields into the form. */
  const applyPreset = (preset: ProducerPreset) => {
    setKeySerializer(preset.keySerializer);
    setValueSerializer(preset.valueSerializer);
    setKeyText(preset.key);
    setValueText(preset.value);
    setHeaders(preset.headers);
    setHeadersMode(preset.headersMode);
    setHeadersJson(preset.headersJson);
    setPartition(preset.partition);
    setCompression(preset.compression);
    setAcks(preset.acks ?? "all");
    setKeySchema(preset.keySchema ?? "");
    setValueSchema(preset.valueSchema ?? "");
    setKeyProtoType(preset.keyProtoType ?? "");
    setValueProtoType(preset.valueProtoType ?? "");
    // A loaded preset already chose its serializers; don't let the schema
    // auto-select effect override them.
    valueAutoRef.current = true;
    keyAutoRef.current = true;
    setValidationError(undefined);
    setHeadersError(undefined);
  };

  const loadSelectedPreset = () => {
    const preset = presets.find((p) => p.id === selectedPresetId);
    if (preset) {
      applyPreset(preset);
    }
  };

  const deleteSelectedPreset = () => {
    if (selectedPresetId) {
      onDeletePreset(selectedPresetId);
      setSelectedPresetId("");
    }
  };

  // Virtualization window.
  const total = filtered.length;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(viewportH / ROW_HEIGHT) + OVERSCAN * 2;
  const endIndex = Math.min(total, startIndex + visibleCount);
  const visible = filtered.slice(startIndex, endIndex);

  // Stats.
  const totalBytes = useMemo(
    () => records.reduce((sum, r) => sum + r.size, 0),
    [records]
  );
  const elapsedMs = startedAt ? Math.max(0, now - startedAt) : 0;
  const produced = status?.produced ?? records.length;
  const rate =
    elapsedMs > 0 ? (produced / (elapsedMs / 1000)).toFixed(1) : "0";

  const addHeader = () =>
    setHeaders((prev) => [...prev, { key: "", value: "" }]);
  const updateHeader = (i: number, patch: Partial<ProduceHeader>) =>
    setHeaders((prev) =>
      prev.map((h, idx) => (idx === i ? { ...h, ...patch } : h))
    );
  const removeHeader = (i: number) =>
    setHeaders((prev) => prev.filter((_, idx) => idx !== i));

  // The active produce error: local validation takes precedence over the
  // host-reported status error. Re-show the banner whenever it changes.
  const produceError = validationError ?? status?.error;
  useEffect(() => {
    setErrorDismissed(false);
  }, [produceError]);

  return (
    <div className="flex flex-col h-full min-h-0">
      <header className="flex items-center justify-between px-4 py-2.5 border-b border-vscode-border">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-sm font-semibold m-0 font-mono truncate">
            {topic}
          </h1>
          <span className="text-[11px] text-vscode-desc">
            {t("producer.title")}
          </span>
          <StatusPill status={status} />
        </div>
        <div className="flex items-center gap-1">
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

      {produceError && !errorDismissed && (
        <ProduceErrorBanner
          message={produceError}
          onDismiss={() => setErrorDismissed(true)}
        />
      )}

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
            <PresetBar
              presets={presets}
              selectedId={selectedPresetId}
              onSelect={setSelectedPresetId}
              onLoad={loadSelectedPreset}
              onDelete={deleteSelectedPreset}
              saving={savingPreset}
              presetName={presetName}
              onPresetNameChange={setPresetName}
              onStartSave={() => setSavingPreset(true)}
              onCancelSave={() => {
                setSavingPreset(false);
                setPresetName("");
              }}
              onConfirmSave={saveCurrentPreset}
            />
            {schema?.registryConfigured && (schema.key || schema.value) && (
              <ProducerSchemaHint schema={schema} />
            )}
            <Section dense title={t("common.key")}>
              <div className="flex flex-col gap-2">
                <LabeledSelect
                  label={t("common.type")}
                  value={keySerializer}
                  onChange={(v) => setKeySerializer(v as DeserializerId)}
                  options={SERIALIZER_IDS.map((id) => ({
                    value: id,
                    label: DESERIALIZER_LABELS[id],
                  }))}
                />
                <textarea
                  value={keyText}
                  onChange={(e) => setKeyText(e.target.value)}
                  placeholder={t("producer.keyPlaceholder")}
                  disabled={randomKeys}
                  className="bg-vscode-input-bg text-vscode-input-fg border border-vscode-input-border rounded px-2 py-1 text-xs font-mono resize-y min-h-[52px] outline-none focus:border-vscode-focus-ring disabled:opacity-50"
                />
                {schemaNeeded(keySerializer) && (
                  <SchemaInputs
                    kind={keySerializer}
                    schema={keySchema}
                    onSchema={setKeySchema}
                    protoType={keyProtoType}
                    onProtoType={setKeyProtoType}
                  />
                )}
              </div>
            </Section>

            <Section dense title={t("common.value")}>
              <div className="flex flex-col gap-2">
                <LabeledSelect
                  label={t("common.type")}
                  value={valueSerializer}
                  onChange={(v) => setValueSerializer(v as DeserializerId)}
                  options={SERIALIZER_IDS.map((id) => ({
                    value: id,
                    label: DESERIALIZER_LABELS[id],
                  }))}
                />
                <textarea
                  value={valueText}
                  onChange={(e) => setValueText(e.target.value)}
                  placeholder={
                    valueSerializer === "json"
                      ? '{ "field": "value" }'
                      : t("common.value")
                  }
                  disabled={randomValues}
                  className="bg-vscode-input-bg text-vscode-input-fg border border-vscode-input-border rounded px-2 py-1 text-xs font-mono resize-y min-h-[80px] outline-none focus:border-vscode-focus-ring disabled:opacity-50"
                />
                {schemaNeeded(valueSerializer) && (
                  <SchemaInputs
                    kind={valueSerializer}
                    schema={valueSchema}
                    onSchema={setValueSchema}
                    protoType={valueProtoType}
                    onProtoType={setValueProtoType}
                  />
                )}
              </div>
            </Section>

            {/* Headers */}
            <Section dense title={t("producer.headers")}>
              <div className="flex flex-col gap-2">
                {/* Mode toggle: key/value pairs or a JSON object */}
                <div className="flex rounded overflow-hidden border border-vscode-border self-start">
                  <button
                    onClick={() => setHeadersMode("pairs")}
                    className={`px-3 py-1 text-xs ${
                      headersMode === "pairs"
                        ? "bg-vscode-btn-bg text-vscode-btn-fg"
                        : "text-vscode-fg"
                    }`}
                  >
                    {t("producer.headersPairs")}
                  </button>
                  <button
                    onClick={() => setHeadersMode("json")}
                    className={`px-3 py-1 text-xs ${
                      headersMode === "json"
                        ? "bg-vscode-btn-bg text-vscode-btn-fg"
                        : "text-vscode-fg"
                    }`}
                  >
                    {t("producer.headersJson")}
                  </button>
                </div>

                {headersMode === "pairs" ? (
                  <>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={addHeader}
                        className="text-vscode-desc hover:text-vscode-fg text-sm px-1"
                        aria-label={t("producer.addHeader")}
                      >
                        +
                      </button>
                      <span className="text-[11px] text-vscode-desc">
                        {t("producer.addHeader")}
                      </span>
                    </div>
                    {headers.length > 0 && (
                      <div className="flex flex-col gap-1">
                        {headers.map((h, i) => (
                          <div key={i} className="flex items-center gap-1">
                            <TextInput
                              value={h.key}
                              onChange={(e) =>
                                updateHeader(i, { key: e.target.value })
                              }
                              placeholder={t("common.key")}
                              className="flex-1 font-mono min-w-0"
                            />
                            <TextInput
                              value={h.value}
                              onChange={(e) =>
                                updateHeader(i, { value: e.target.value })
                              }
                              placeholder={t("common.value")}
                              className="flex-1 font-mono min-w-0"
                            />
                            <button
                              onClick={() => removeHeader(i)}
                              className="text-vscode-desc hover:text-vscode-fg px-1 shrink-0"
                              aria-label={t("common.remove")}
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <textarea
                      value={headersJson}
                      onChange={(e) => {
                        setHeadersJson(e.target.value);
                        if (headersError) {
                          setHeadersError(undefined);
                        }
                      }}
                      placeholder={t("producer.headersJsonPlaceholder")}
                      className="bg-vscode-input-bg text-vscode-input-fg border border-vscode-input-border rounded px-2 py-1 text-xs font-mono resize-y min-h-[72px] outline-none focus:border-vscode-focus-ring"
                    />
                    <span className="text-[11px] text-vscode-desc">
                      {t("producer.headerValueJsonHint")}
                    </span>
                    {headersError && (
                      <span className="text-[11px] text-vscode-danger">
                        {headersError}
                      </span>
                    )}
                  </>
                )}
              </div>
            </Section>

            {/* Flow */}
            <Section dense title={t("producer.flow")}>
              <div className="flex flex-col gap-2">
                <LabeledInput
                  label={t("producer.recordsAtATime")}
                  type="number"
                  value={String(recordsAtATime)}
                  onChange={(v) => setRecordsAtATime(Math.max(1, Number(v)))}
                />
                <label className="flex items-center gap-2 text-xs text-vscode-fg">
                  <input
                    type="checkbox"
                    checked={randomKeys}
                    onChange={(e) => setRandomKeys(e.target.checked)}
                  />
                  {t("producer.generateRandomKeys")}
                </label>
                <label className="flex items-center gap-2 text-xs text-vscode-fg">
                  <input
                    type="checkbox"
                    checked={randomValues}
                    onChange={(e) => setRandomValues(e.target.checked)}
                  />
                  {t("producer.generateRandomValues")}
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-vscode-desc w-[70px]">
                    {t("producer.mode")}
                  </span>
                  <div className="flex rounded overflow-hidden border border-vscode-border">
                    <button
                      onClick={() => setMode("manual")}
                      className={`px-3 py-1 text-xs ${
                        mode === "manual"
                          ? "bg-vscode-btn-bg text-vscode-btn-fg"
                          : "text-vscode-fg"
                      }`}
                    >
                      {t("producer.modeManual")}
                    </button>
                    <button
                      onClick={() => setMode("auto")}
                      className={`px-3 py-1 text-xs ${
                        mode === "auto"
                          ? "bg-vscode-btn-bg text-vscode-btn-fg"
                          : "text-vscode-fg"
                      }`}
                    >
                      {t("producer.modeAuto")}
                    </button>
                  </div>
                </div>
                {mode === "auto" && (
                  <span className="text-[11px] text-vscode-desc">
                    {t("producer.autoModeHint")}
                  </span>
                )}
              </div>
            </Section>

            {/* Options */}
            <Section dense title={t("producer.options")}>
              <div className="flex flex-col gap-2">
                <LabeledInput
                  label={t("common.partition")}
                  type="number"
                  value={partition}
                  onChange={setPartition}
                  placeholder={t("common.all")}
                />
                <LabeledSelect
                  label={t("producer.compression")}
                  value={compression}
                  onChange={(v) => setCompression(v as CompressionId)}
                  options={[
                    { value: "none", label: t("common.none") },
                    { value: "gzip", label: t("producer.compressionGzip") },
                    { value: "snappy", label: t("producer.compressionSnappy") },
                  ]}
                />
                <label className="flex items-center gap-2 text-xs text-vscode-fg">
                  <input
                    type="checkbox"
                    checked={idempotent}
                    onChange={(e) => setIdempotent(e.target.checked)}
                  />
                  {t("producer.idempotence")}
                </label>
                {idempotent && (
                  <span className="text-[11px] text-vscode-desc pl-6">
                    {t("producer.idempotenceHint")}
                  </span>
                )}
                <div className="flex items-center gap-2">
                  <span className="text-xs text-vscode-desc w-[70px]">
                    {t("producer.acks")}
                  </span>
                  <div className="flex rounded overflow-hidden border border-vscode-border">
                    {(["none", "leader", "all"] as AckLevel[]).map((level) => (
                      <button
                        key={level}
                        disabled={idempotent}
                        onClick={() => setAcks(level)}
                        className={`px-3 py-1 text-xs ${
                          effectiveAcks === level
                            ? "bg-vscode-btn-bg text-vscode-btn-fg"
                            : "text-vscode-fg"
                        } ${idempotent ? "opacity-60 cursor-not-allowed" : ""}`}
                      >
                        {t(`producer.acks.${level}`)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </Section>
          </div>

          <div className="p-3 border-t border-vscode-border-subtle shrink-0">
            {running ? (
              <Button variant="secondary" onClick={onStop}>
                ◼ {t("common.stop")}
              </Button>
            ) : (
              <Button onClick={produce}>▷ {t("producer.produce")}</Button>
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
                total: records.length.toLocaleString(),
              })}
            </span>
          </div>

          <div className="text-xs border-b border-vscode-border">
            <div className="grid grid-cols-[1.5fr_1.3fr_1.3fr_2.5fr_70px_80px] gap-2 px-3 py-1.5 text-vscode-desc font-medium">
              <span>{t("common.topic")}</span>
              <span>{t("common.timestamp")}</span>
              <span>{t("common.key")}</span>
              <span>{t("common.value")}</span>
              <span>{t("common.partition")}</span>
              <span>{t("producer.duration")}</span>
            </div>
            <div className="grid grid-cols-[1.5fr_1.3fr_1.3fr_2.5fr_70px_80px] gap-2 px-3 pb-1.5">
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
              <span />
            </div>
          </div>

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
                {t("producer.empty")}
              </div>
            ) : (
              <div style={{ height: total * ROW_HEIGHT, position: "relative" }}>
                {visible.map((r, i) => {
                  const index = startIndex + i;
                  const isSel =
                    selected?.offset === r.offset &&
                    selected?.partition === r.partition &&
                    selected === r;
                  return (
                    <div
                      key={`${r.partition}-${r.offset}-${index}`}
                      onClick={() => setSelected(r)}
                      className={`grid grid-cols-[1.5fr_1.3fr_1.3fr_2.5fr_70px_80px] gap-2 px-3 items-center text-xs font-mono cursor-pointer border-b border-vscode-border/40 ${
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
                        {formatTs(r.timestamp)}
                      </span>
                      <span className="truncate">{preview(r.key)}</span>
                      <span
                        className="truncate"
                        style={
                          r.error
                            ? { color: "var(--vscode-errorForeground)" }
                            : undefined
                        }
                      >
                        {r.error ? `⚠ ${r.error}` : preview(r.value)}
                      </span>
                      <span className="truncate">{r.partition}</span>
                      <span className="truncate">{r.durationMs}ms</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {selected && (
            <RecordDetail
              record={selected}
              onClose={() => setSelected(undefined)}
            />
          )}

          <div className="px-4 py-1.5 border-t border-vscode-border text-[11px] text-vscode-desc flex items-center gap-4 font-mono">
            <span>
              {t("consumer.stats.records", {
                count: produced.toLocaleString(),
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

/**
 * Save/load/delete UI for producer event presets. Lets a developer store the
 * current message and replay it later without re-typing key/value/headers.
 */
function PresetBar({
  presets,
  selectedId,
  onSelect,
  onLoad,
  onDelete,
  saving,
  presetName,
  onPresetNameChange,
  onStartSave,
  onCancelSave,
  onConfirmSave,
}: {
  presets: ProducerPreset[];
  selectedId: string;
  onSelect: (id: string) => void;
  onLoad: () => void;
  onDelete: () => void;
  saving: boolean;
  presetName: string;
  onPresetNameChange: (name: string) => void;
  onStartSave: () => void;
  onCancelSave: () => void;
  onConfirmSave: () => void;
}) {
  const t = useT();
  return (
    <div className="rounded-md border border-vscode-border-subtle bg-vscode-surface p-2.5 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] uppercase tracking-wide text-vscode-desc font-medium">
          {t("producer.presets")}
        </span>
        {!saving && (
          <button
            onClick={onStartSave}
            title={t("producer.savePreset")}
            className="text-[11px] px-2 py-0.5 rounded border border-vscode-border hover:bg-vscode-list-hover text-vscode-fg"
          >
            ＋ {t("producer.savePreset")}
          </button>
        )}
      </div>

      {saving && (
        <div className="flex items-center gap-1.5">
          <TextInput
            autoFocus
            value={presetName}
            placeholder={t("producer.presetNamePlaceholder")}
            onChange={(e) => onPresetNameChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                onConfirmSave();
              } else if (e.key === "Escape") {
                onCancelSave();
              }
            }}
            className="flex-1 text-xs"
          />
          <button
            onClick={onConfirmSave}
            disabled={presetName.trim() === ""}
            className="text-[11px] px-2 py-1 rounded bg-vscode-btn-bg text-vscode-btn-fg hover:bg-vscode-btn-hover disabled:opacity-50"
          >
            {t("common.save")}
          </button>
          <button
            onClick={onCancelSave}
            aria-label={t("common.cancel")}
            title={t("common.cancel")}
            className="text-[11px] px-1.5 py-1 rounded text-vscode-desc hover:text-vscode-fg"
          >
            ✕
          </button>
        </div>
      )}

      {presets.length === 0 ? (
        <span className="text-[11px] text-vscode-desc">
          {t("producer.noPresets")}
        </span>
      ) : (
        <div className="flex items-center gap-1.5">
          <Select
            value={selectedId}
            onChange={(e) => onSelect(e.target.value)}
            aria-label={t("producer.presets")}
            className="flex-1 text-xs"
          >
            <option value="">{t("producer.selectPreset")}</option>
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <button
            onClick={onLoad}
            disabled={selectedId === ""}
            className="text-[11px] px-2 py-1 rounded border border-vscode-border hover:bg-vscode-list-hover text-vscode-fg disabled:opacity-50"
          >
            {t("producer.loadPreset")}
          </button>
          <button
            onClick={onDelete}
            disabled={selectedId === ""}
            aria-label={t("common.delete")}
            title={t("common.delete")}
            className="text-[11px] px-1.5 py-1 rounded text-vscode-desc hover:text-vscode-error disabled:opacity-50"
          >
            🗑
          </button>
        </div>
      )}
    </div>
  );
}

/** A prominent, dismissible error banner for produce failures. */
function ProduceErrorBanner({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss: () => void;
}) {
  const t = useT();
  return (
    <div
      role="alert"
      className="mx-4 mt-3 rounded-md border px-3 py-2.5 flex items-start gap-3"
      style={{
        borderColor:
          "var(--vscode-inputValidation-errorBorder, var(--vscode-errorForeground))",
        background: "var(--vscode-inputValidation-errorBackground, transparent)",
      }}
    >
      <span
        aria-hidden
        className="text-base leading-none mt-0.5 shrink-0"
        style={{ color: "var(--vscode-errorForeground)" }}
      >
        ⛔
      </span>
      <div className="flex-1 min-w-0">
        <div
          className="text-xs font-semibold"
          style={{ color: "var(--vscode-errorForeground)" }}
        >
          {t("producer.errorTitle")}
        </div>
        <div className="text-xs text-vscode-fg break-words mt-0.5">
          {message}
        </div>
      </div>
      <button
        onClick={onDismiss}
        aria-label={t("common.dismiss")}
        title={t("common.dismiss")}
        className="text-vscode-desc hover:text-vscode-fg p-0.5 rounded shrink-0 leading-none"
      >
        ✕
      </button>
    </div>
  );
}

/** Shows the topic's registry schema so the producer encodes against it. */
function ProducerSchemaHint({ schema }: { schema: TopicSchemas }) {
  const t = useT();
  const rows: { label: string; info: SchemaVersionInfo }[] = [];
  if (schema.key) {
    rows.push({ label: t("topic.schemaKey"), info: schema.key });
  }
  if (schema.value) {
    rows.push({ label: t("topic.schemaValue"), info: schema.value });
  }
  return (
    <div className="rounded-lg border border-vscode-border-strong bg-vscode-surface-raised p-3 flex flex-col gap-1.5">
      <span className="text-[11px] uppercase tracking-wide text-vscode-desc font-medium">
        {t("topic.schema")}
      </span>
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-vscode-fg w-10">{r.label}</span>
          <TypeBadge>{SCHEMA_TYPE_LABEL[r.info.schemaType]}</TypeBadge>
          <span className="text-[11px] text-vscode-desc font-mono break-all">
            {r.info.subject}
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
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-vscode-desc">{label}</span>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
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
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-vscode-desc break-all">{label}</span>
      <TextInput
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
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
}: {
  kind: DeserializerId;
  schema: string;
  onSchema: (v: string) => void;
  protoType: string;
  onProtoType: (v: string) => void;
}) {
  const t = useT();

  return (
    <div className="flex flex-col gap-2">
      <textarea
        value={schema}
        onChange={(e) => onSchema(e.target.value)}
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

function RecordDetail({
  record,
  onClose,
}: {
  record: ProducedRecord;
  onClose: () => void;
}) {
  const t = useT();

  return (
    <div className="border-t border-vscode-border-strong bg-vscode-surface-raised max-h-[45%] overflow-auto flex flex-col">
      <div className="flex items-center justify-between px-4 py-2 border-b border-vscode-border-subtle bg-vscode-surface-raised sticky top-0 z-10">
        <div className="flex items-center gap-2 flex-wrap">
          <MetaChip label={t("common.partition")} value={record.partition} />
          <MetaChip label={t("common.offset")} value={record.offset} />
          <MetaChip label="ts" value={formatTs(record.timestamp)} />
          <MetaChip label="dur" value={`${record.durationMs}ms`} />
          <MetaChip label="size" value={`${record.size} B`} />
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
        {record.error && (
          <div className="lg:col-span-2 text-xs text-vscode-danger rounded-md border border-vscode-danger px-3 py-2">
            {record.error}
          </div>
        )}
        <FieldBlock title={t("common.key")} text={record.key} />
        <FieldBlock title={t("common.value")} text={record.value} />
        {record.headers.length > 0 && (
          <div className="flex flex-col gap-1.5 lg:col-span-2">
            <span className="text-xs font-semibold text-vscode-heading-fg">
              {t("producer.headers")}
            </span>
            <div className="flex flex-col divide-y divide-vscode-border-subtle rounded-md border border-vscode-border-subtle bg-vscode-surface overflow-hidden">
              {record.headers.map((h, i) => (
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

function StatusPill({ status }: { status?: ProduceStatus }) {
  const t = useT();
  const state = status?.state ?? "idle";
  const color =
    state === "running" || state === "producing"
      ? "var(--vscode-charts-green)"
      : state === "error"
      ? "var(--vscode-errorForeground)"
      : "var(--vscode-descriptionForeground)";
  const label =
    state === "running"
      ? t("producer.modeAuto")
      : state === "producing"
      ? t("producer.status.producing")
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

function applyColumnFilters(
  records: ProducedRecord[],
  topic: string,
  filters: ColumnFilters
): ProducedRecord[] {
  const active = Object.values(filters).some((v) => v.trim() !== "");
  if (!active) {
    return records;
  }
  const t = filters.topic.toLowerCase();
  const k = filters.key.toLowerCase();
  const v = filters.value.toLowerCase();
  const p = filters.partition.trim();
  return records.filter((r) => {
    if (t && !topic.toLowerCase().includes(t)) {
      return false;
    }
    if (k && !(r.key ?? "").toLowerCase().includes(k)) {
      return false;
    }
    if (v && !(r.value ?? "").toLowerCase().includes(v)) {
      return false;
    }
    if (p && !String(r.partition).includes(p)) {
      return false;
    }
    return true;
  });
}

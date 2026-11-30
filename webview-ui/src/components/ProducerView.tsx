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
import { vscode } from "../vscode";
import { useT } from "../i18n";
import { formatBytes, formatElapsed, formatTs, preview } from "../format";
import {
  Button,
  Checkbox,
  IconButton,
  MiniField,
  Notice,
  Pane,
  Segmented,
  Select,
  TextArea,
  TextInput,
  type Tone,
} from "./ui";
import {
  DetailSplit,
  type GridColumn,
  GridEmpty,
  RecordBody,
  RecordGrid,
  SchemaPane,
  StatusBar,
  StreamFrame,
  useElapsed,
} from "./StreamLayout";

const SERIALIZER_IDS: DeserializerId[] = [
  "string",
  "json",
  "hex",
  "base64",
  "avro",
  "protobuf",
  "schema-registry",
];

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
  key: string;
  value: string;
  partition: string;
}

const EMPTY_FILTERS: ColumnFilters = {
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

  const [filters, setFilters] = useState<ColumnFilters>(EMPTY_FILTERS);
  const [selected, setSelected] = useState<ProducedRecord | undefined>();

  // Preset UI: selected preset in the dropdown, and the inline save-name input.
  const [selectedPresetId, setSelectedPresetId] = useState("");
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetName, setPresetName] = useState("");

  const [startedAt, setStartedAt] = useState<number | undefined>();
  const running = status?.state === "running";
  const elapsedMs = useElapsed(
    running || status?.state === "producing",
    startedAt
  );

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
    () => applyColumnFilters(records, filters),
    [records, filters]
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

  const totalBytes = useMemo(
    () => records.reduce((sum, r) => sum + r.size, 0),
    [records]
  );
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

  const serializerOptions = SERIALIZER_IDS.map((id) => (
    <option key={id} value={id}>
      {DESERIALIZER_LABELS[id]}
    </option>
  ));

  const columns: GridColumn<ProducedRecord>[] = [
    {
      id: "partition",
      label: t("common.partition"),
      width: "84px",
      render: (r) => r.partition,
      filterable: true,
    },
    {
      id: "offset",
      label: t("common.offset"),
      width: "96px",
      render: (r) => r.offset,
    },
    {
      id: "timestamp",
      label: t("common.timestamp"),
      width: "minmax(176px, 0.9fr)",
      render: (r) => formatTs(r.timestamp),
      muted: true,
    },
    {
      id: "key",
      label: t("common.key"),
      width: "minmax(80px, 1fr)",
      render: (r) => preview(r.key),
      filterable: true,
    },
    {
      id: "value",
      label: t("common.value"),
      width: "minmax(120px, 3fr)",
      render: (r) =>
        r.error ? (
          <span style={{ color: "var(--sl-error)" }}>{r.error}</span>
        ) : (
          preview(r.value)
        ),
      filterable: true,
    },
    {
      id: "duration",
      label: t("producer.duration"),
      width: "80px",
      render: (r) => `${r.durationMs} ms`,
      muted: true,
      align: "right",
    },
  ];

  return (
    <StreamFrame
      icon="send"
      kind={t("producer.title")}
      topic={topic}
      tone={produceTone(status)}
      statusLabel={produceStatusLabel(status, t)}
      notice={
        produceError && !errorDismissed ? (
          <Notice
            tone="error"
            title={t("producer.errorTitle")}
            onDismiss={() => setErrorDismissed(true)}
          >
            {produceError}
          </Notice>
        ) : undefined
      }
      toolbar={
        <>
          <IconButton
            icon="refresh"
            label={t("producer.refreshSchema")}
            onClick={() =>
              vscode.postMessage({
                command: "requestTopicSchema",
                payload: { clusterId, topic },
              })
            }
          />
          <IconButton
            icon="clear-all"
            label={t("common.clear")}
            onClick={() => {
              setSelected(undefined);
              onClear();
            }}
          />
        </>
      }
      primary={
        running ? (
          <Button variant="secondary" icon="debug-stop" onClick={onStop}>
            {t("common.stop")}
          </Button>
        ) : (
          <Button icon="send" onClick={produce}>
            {t("producer.produce")}
          </Button>
        )
      }
      sidebar={
        <>
          <PresetPane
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
          <SchemaPane schema={schema} />

          <Pane title={t("common.key")}>
            <MiniField label={t("producer.serializer")}>
              <Select
                value={keySerializer}
                onChange={(e) => setKeySerializer(e.target.value as DeserializerId)}
              >
                {serializerOptions}
              </Select>
            </MiniField>
            <TextArea
              value={keyText}
              onChange={(e) => setKeyText(e.target.value)}
              placeholder={t("producer.keyPlaceholder")}
              aria-label={t("common.key")}
              disabled={randomKeys}
              rows={2}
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
          </Pane>

          <Pane title={t("common.value")}>
            <MiniField label={t("producer.serializer")}>
              <Select
                value={valueSerializer}
                onChange={(e) =>
                  setValueSerializer(e.target.value as DeserializerId)
                }
              >
                {serializerOptions}
              </Select>
            </MiniField>
            <TextArea
              value={valueText}
              onChange={(e) => setValueText(e.target.value)}
              placeholder={
                valueSerializer === "json"
                  ? '{ "field": "value" }'
                  : t("common.value")
              }
              aria-label={t("common.value")}
              disabled={randomValues}
              rows={8}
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
          </Pane>

          <Pane
            title={t("producer.headers")}
            actions={
              headersMode === "pairs" ? (
                <IconButton
                  icon="add"
                  label={t("producer.addHeader")}
                  onClick={addHeader}
                />
              ) : undefined
            }
          >
            <Segmented<"pairs" | "json">
              label={t("producer.headers")}
              value={headersMode}
              onChange={setHeadersMode}
              options={[
                { value: "pairs", label: t("producer.headersPairs") },
                { value: "json", label: t("producer.headersJson") },
              ]}
            />
            {headersMode === "pairs" ? (
              headers.length === 0 ? (
                <button type="button" className="sl-link self-start text-xs" onClick={addHeader}>
                  {t("producer.addHeader")}
                </button>
              ) : (
                <div className="flex flex-col gap-1">
                  {headers.map((h, i) => (
                    <div key={i} className="flex items-center gap-1">
                      <TextInput
                        value={h.key}
                        onChange={(e) => updateHeader(i, { key: e.target.value })}
                        placeholder={t("common.key")}
                        className="flex-1 sl-mono"
                      />
                      <TextInput
                        value={h.value}
                        onChange={(e) => updateHeader(i, { value: e.target.value })}
                        placeholder={t("common.value")}
                        className="flex-1 sl-mono"
                      />
                      <IconButton
                        icon="close"
                        label={t("common.remove")}
                        onClick={() => removeHeader(i)}
                      />
                    </div>
                  ))}
                </div>
              )
            ) : (
              <>
                <TextArea
                  value={headersJson}
                  onChange={(e) => {
                    setHeadersJson(e.target.value);
                    if (headersError) {
                      setHeadersError(undefined);
                    }
                  }}
                  placeholder={t("producer.headersJsonPlaceholder")}
                  aria-label={t("producer.headers")}
                  className={headersError ? "sl-input--invalid" : undefined}
                  rows={4}
                />
                <span className="text-[11px] text-vscode-desc">
                  {t("producer.headerValueJsonHint")}
                </span>
                {headersError && (
                  <span className="text-[11px]" style={{ color: "var(--sl-error)" }}>
                    {headersError}
                  </span>
                )}
              </>
            )}
          </Pane>

          <Pane title={t("producer.flow")}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-vscode-desc">{t("producer.mode")}</span>
              <Segmented<ProduceMode>
                label={t("producer.mode")}
                value={mode}
                onChange={setMode}
                options={[
                  { value: "manual", label: t("producer.modeManual") },
                  { value: "auto", label: t("producer.modeAuto") },
                ]}
              />
            </div>
            {mode === "auto" && (
              <span className="text-[11px] text-vscode-desc">
                {t("producer.autoModeHint")}
              </span>
            )}
            <MiniField label={t("producer.recordsAtATime")}>
              <TextInput
                type="number"
                min={1}
                value={String(recordsAtATime)}
                onChange={(e) => setRecordsAtATime(Math.max(1, Number(e.target.value)))}
              />
            </MiniField>
            <Checkbox
              checked={randomKeys}
              onChange={setRandomKeys}
              label={t("producer.generateRandomKeys")}
            />
            <Checkbox
              checked={randomValues}
              onChange={setRandomValues}
              label={t("producer.generateRandomValues")}
            />
          </Pane>

          <Pane title={t("producer.options")} defaultOpen={false}>
            <div className="grid grid-cols-2 gap-2">
              <MiniField label={t("common.partition")}>
                <TextInput
                  type="number"
                  value={partition}
                  onChange={(e) => setPartition(e.target.value)}
                  placeholder={t("common.all")}
                />
              </MiniField>
              <MiniField label={t("producer.compression")}>
                <Select
                  value={compression}
                  onChange={(e) => setCompression(e.target.value as CompressionId)}
                >
                  <option value="none">{t("common.none")}</option>
                  <option value="gzip">{t("producer.compressionGzip")}</option>
                  <option value="snappy">{t("producer.compressionSnappy")}</option>
                </Select>
              </MiniField>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-vscode-desc">{t("producer.acks")}</span>
              <Segmented<AckLevel>
                label={t("producer.acks")}
                value={effectiveAcks}
                onChange={setAcks}
                disabled={idempotent}
                options={(["none", "leader", "all"] as AckLevel[]).map((level) => ({
                  value: level,
                  label: t(`producer.acks.${level}`),
                }))}
              />
            </div>
            <Checkbox
              checked={idempotent}
              onChange={setIdempotent}
              label={t("producer.idempotence")}
            />
            {idempotent && (
              <span className="text-[11px] text-vscode-desc pl-6 -mt-1">
                {t("producer.idempotenceHint")}
              </span>
            )}
          </Pane>
        </>
      }
    >
      <RecordGrid
        columns={columns}
        rows={filtered}
        rowKey={(r, i) => `${r.partition}-${r.offset}-${i}`}
        isSelected={(r) => selected === r}
        onSelect={setSelected}
        filters={filters as unknown as Record<string, string>}
        onFilterChange={(id, v) => setFilters((f) => ({ ...f, [id]: v }))}
        empty={<GridEmpty icon="send">{t("producer.empty")}</GridEmpty>}
      />

      {selected && (
        <DetailSplit
          onClose={() => setSelected(undefined)}
          meta={[
            { label: t("common.partition"), value: selected.partition },
            { label: t("common.offset"), value: selected.offset },
            { label: t("common.timestamp"), value: formatTs(selected.timestamp) },
            { label: t("producer.duration"), value: `${selected.durationMs} ms` },
            { label: t("stream.size"), value: formatBytes(selected.size) },
          ]}
        >
          <RecordBody
            keyText={selected.key}
            valueText={selected.value}
            headers={selected.headers}
            error={selected.error}
          />
        </DetailSplit>
      )}

      <StatusBar
        items={[
          {
            icon: "symbol-event",
            text: t("consumer.stats.records", { count: produced.toLocaleString() }),
          },
          { icon: "database", text: formatBytes(totalBytes) },
          { icon: "pulse", text: t("consumer.stats.recordsPerSecond", { rate }) },
          { icon: "watch", text: formatElapsed(elapsedMs) },
        ]}
        right={
          <span>
            {t("consumer.filteredRows", {
              filtered: filtered.length.toLocaleString(),
              total: records.length.toLocaleString(),
            })}
          </span>
        }
      />
    </StreamFrame>
  );
}

function produceTone(status?: ProduceStatus): Tone {
  switch (status?.state) {
    case "running":
      return "live";
    case "producing":
      return "warn";
    case "error":
      return "error";
    default:
      return "idle";
  }
}

function produceStatusLabel(
  status: ProduceStatus | undefined,
  t: ReturnType<typeof useT>
): string {
  switch (status?.state) {
    case "running":
      return t("producer.status.auto");
    case "producing":
      return t("producer.status.producing");
    case "stopped":
      return t("status.stopped");
    case "error":
      return t("status.error");
    default:
      return t("status.ready");
  }
}

/**
 * Save/load/delete UI for producer event presets. Lets a developer store the
 * current message and replay it later without re-typing key/value/headers.
 */
function PresetPane({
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
    <Pane
      title={t("producer.presets")}
      actions={
        !saving ? (
          <IconButton
            icon="save"
            label={t("producer.savePreset")}
            onClick={onStartSave}
          />
        ) : undefined
      }
    >
      {saving && (
        <div className="flex items-center gap-1">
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
            className="flex-1"
          />
          <Button onClick={onConfirmSave} disabled={presetName.trim() === ""}>
            {t("common.save")}
          </Button>
          <IconButton icon="close" label={t("common.cancel")} onClick={onCancelSave} />
        </div>
      )}

      {presets.length === 0 ? (
        !saving && (
          <span className="text-xs text-vscode-desc">{t("producer.noPresets")}</span>
        )
      ) : (
        <div className="flex items-center gap-1">
          <Select
            value={selectedId}
            onChange={(e) => onSelect(e.target.value)}
            aria-label={t("producer.presets")}
            className="flex-1"
          >
            <option value="">{t("producer.selectPreset")}</option>
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <Button variant="secondary" onClick={onLoad} disabled={selectedId === ""}>
            {t("producer.loadPreset")}
          </Button>
          <IconButton
            icon="trash"
            label={t("common.delete")}
            onClick={onDelete}
            disabled={selectedId === ""}
          />
        </div>
      )}
    </Pane>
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
    <>
      <TextArea
        value={schema}
        onChange={(e) => onSchema(e.target.value)}
        rows={4}
        aria-label={t("topic.schema")}
        placeholder={
          kind === "avro"
            ? t("consumer.avroSchemaPlaceholder")
            : t("consumer.protobufSchemaPlaceholder")
        }
      />
      {kind === "protobuf" && (
        <TextInput
          value={protoType}
          onChange={(e) => onProtoType(e.target.value)}
          placeholder={t("consumer.protoTypePlaceholder")}
          className="sl-mono"
        />
      )}
    </>
  );
}

function applyColumnFilters(
  records: ProducedRecord[],
  filters: ColumnFilters
): ProducedRecord[] {
  const active = Object.values(filters).some((v) => v.trim() !== "");
  if (!active) {
    return records;
  }
  const k = filters.key.toLowerCase();
  const v = filters.value.toLowerCase();
  const p = filters.partition.trim();
  return records.filter((r) => {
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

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
import { vscode } from "../vscode";
import { useT } from "../i18n";
import { formatBytes, formatElapsed, formatTs, preview } from "../format";
import {
  Button,
  IconButton,
  MiniField,
  Pane,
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

function schemaNeeded(id: DeserializerId): boolean {
  return id === "avro" || id === "protobuf";
}

type FilterId = "partition" | "offset" | "key" | "value";
type ColumnFilters = Record<FilterId, string>;

const EMPTY_FILTERS: ColumnFilters = {
  partition: "",
  offset: "",
  key: "",
  value: "",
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

  const [filters, setFilters] = useState<ColumnFilters>(EMPTY_FILTERS);
  const [selected, setSelected] = useState<ConsumedMessage | undefined>();

  const [startedAt, setStartedAt] = useState<number | undefined>();
  const running = status?.state === "running" || status?.state === "starting";
  const elapsedMs = useElapsed(running, startedAt);

  // Fetch the topic's registry schema once so the UI can show it and default
  // to registry-aware decoding.
  const requestSchema = () =>
    vscode.postMessage({
      command: "requestTopicSchema",
      payload: { clusterId, topic },
    });
  useEffect(requestSchema, [clusterId, topic]);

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
  }, [status?.state]);

  const filtered = useMemo(
    () => applyColumnFilters(messages, filters),
    [messages, filters]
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
    setSelected(undefined);
    onClear();
    onStart(options);
  };

  const totalBytes = useMemo(
    () => messages.reduce((sum, m) => sum + m.size, 0),
    [messages]
  );
  const received = status?.received ?? messages.length;
  const rate = elapsedMs > 0 ? (received / (elapsedMs / 1000)).toFixed(1) : "0";

  const deserializerOptions = DESERIALIZER_IDS.map((id) => (
    <option key={id} value={id}>
      {DESERIALIZER_LABELS[id]}
    </option>
  ));

  const columns: GridColumn<ConsumedMessage>[] = [
    {
      id: "partition",
      label: t("common.partition"),
      width: "84px",
      render: (m) => m.partition,
      filterable: true,
    },
    {
      id: "offset",
      label: t("common.offset"),
      width: "96px",
      render: (m) => m.offset,
      filterable: true,
    },
    {
      id: "timestamp",
      label: t("common.timestamp"),
      width: "minmax(176px, 0.9fr)",
      render: (m) => formatTs(m.timestamp),
      muted: true,
    },
    {
      id: "key",
      label: t("common.key"),
      width: "minmax(80px, 1fr)",
      render: (m) => preview(m.key.text),
      filterable: true,
    },
    {
      id: "value",
      label: t("common.value"),
      width: "minmax(120px, 3fr)",
      render: (m) => preview(m.value.text),
      filterable: true,
    },
  ];

  return (
    <StreamFrame
      icon="inbox"
      kind={t("consumer.kind")}
      topic={topic}
      tone={streamTone(status)}
      statusLabel={statusLabel(status, t)}
      toolbar={
        <>
          <IconButton
            icon="refresh"
            label={t("producer.refreshSchema")}
            onClick={requestSchema}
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
          <Button icon="play" onClick={start}>
            {t("consumer.startConsuming")}
          </Button>
        )
      }
      sidebar={
        <>
          <SchemaPane schema={schema} />
          <Pane title={t("common.key")}>
            <MiniField label={t("consumer.deserializer")}>
              <Select
                value={keyDeserializer}
                onChange={(e) => setKeyDeserializer(e.target.value as DeserializerId)}
                disabled={running}
              >
                {deserializerOptions}
              </Select>
            </MiniField>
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
          </Pane>

          <Pane title={t("common.value")}>
            <MiniField label={t("consumer.deserializer")}>
              <Select
                value={valueDeserializer}
                onChange={(e) =>
                  setValueDeserializer(e.target.value as DeserializerId)
                }
                disabled={running}
              >
                {deserializerOptions}
              </Select>
            </MiniField>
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
          </Pane>

          <Pane title={t("consumer.rangeAndFilters")}>
            <MiniField label={t("consumer.startFrom")}>
              <Select
                value={positionType}
                onChange={(e) => setPositionType(e.target.value as PositionType)}
                disabled={running}
              >
                <option value="latest">{t("consumer.position.latest")}</option>
                <option value="earliest">{t("consumer.position.earliest")}</option>
                <option value="offset">{t("common.offset")}</option>
                <option value="timestamp">{t("common.timestamp")}</option>
              </Select>
            </MiniField>
            {positionType === "offset" && (
              <MiniField label={t("common.offset")}>
                <TextInput
                  type="number"
                  value={offsetValue}
                  onChange={(e) => setOffsetValue(e.target.value)}
                  disabled={running}
                />
              </MiniField>
            )}
            {positionType === "timestamp" && (
              <MiniField label={t("consumer.time")}>
                <TextInput
                  type="datetime-local"
                  value={timestampValue}
                  onChange={(e) => setTimestampValue(e.target.value)}
                  disabled={running}
                />
              </MiniField>
            )}
            <div className="grid grid-cols-2 gap-2">
              <MiniField label={t("consumer.limit")}>
                <TextInput
                  type="number"
                  value={limit}
                  onChange={(e) => setLimit(e.target.value)}
                  disabled={running}
                  placeholder={t("common.none")}
                />
              </MiniField>
              <MiniField label={t("common.partition")}>
                <TextInput
                  type="number"
                  value={partition}
                  onChange={(e) => setPartition(e.target.value)}
                  disabled={running}
                  placeholder={t("common.all")}
                />
              </MiniField>
            </div>
          </Pane>

          <Pane defaultOpen={false} title={t("consumer.advancedSettings")}>
            <MiniField label={t("consumer.bufferMaxMessages")}>
              <TextInput
                type="number"
                value={String(bufferLimit)}
                onChange={(e) =>
                  onBufferLimitChange(Math.max(1, Number(e.target.value)))
                }
              />
            </MiniField>
            <MiniField label="fetch.max.wait.ms">
              <TextInput
                type="number"
                value={maxWait}
                onChange={(e) => setMaxWait(e.target.value)}
                disabled={running}
              />
            </MiniField>
            <MiniField label="fetch.max.bytes">
              <TextInput
                type="number"
                value={maxBytes}
                onChange={(e) => setMaxBytes(e.target.value)}
                disabled={running}
              />
            </MiniField>
            <MiniField label="max.partition.fetch.bytes">
              <TextInput
                type="number"
                value={maxPartitionBytes}
                onChange={(e) => setMaxPartitionBytes(e.target.value)}
                disabled={running}
              />
            </MiniField>
          </Pane>
        </>
      }
    >
      <RecordGrid
        columns={columns}
        rows={filtered}
        rowKey={(m, i) => `${m.partition}-${m.offset}-${i}`}
        isSelected={(m) =>
          selected?.offset === m.offset && selected?.partition === m.partition
        }
        onSelect={setSelected}
        filters={filters}
        onFilterChange={(id, v) => setFilters((f) => ({ ...f, [id]: v }))}
        empty={
          <GridEmpty icon={running ? "loading" : "inbox"}>
            {running ? t("consumer.waiting") : t("consumer.empty")}
          </GridEmpty>
        }
      />

      {selected && (
        <DetailSplit
          onClose={() => setSelected(undefined)}
          meta={[
            { label: t("common.partition"), value: selected.partition },
            { label: t("common.offset"), value: selected.offset },
            { label: t("common.timestamp"), value: formatTs(selected.timestamp) },
            { label: t("stream.size"), value: formatBytes(selected.size) },
          ]}
        >
          <RecordBody
            keyText={selected.key.text}
            keyFormat={selected.key.format}
            keyError={selected.key.error}
            valueText={selected.value.text}
            valueFormat={selected.value.format}
            valueError={selected.value.error}
            headers={selected.headers}
          />
        </DetailSplit>
      )}

      <StatusBar
        items={[
          {
            icon: "symbol-event",
            text: t("consumer.stats.records", { count: received.toLocaleString() }),
          },
          { icon: "database", text: formatBytes(totalBytes) },
          { icon: "pulse", text: t("consumer.stats.recordsPerSecond", { rate }) },
          { icon: "watch", text: formatElapsed(elapsedMs) },
        ]}
        right={
          status?.error ? (
            <span style={{ color: "var(--sl-error)" }} className="truncate">
              {status.error}
            </span>
          ) : (
            <span>
              {t("consumer.filteredRows", {
                filtered: filtered.length.toLocaleString(),
                total: messages.length.toLocaleString(),
              })}
            </span>
          )
        }
      />
    </StreamFrame>
  );
}

function streamTone(status?: ConsumeStatus): Tone {
  switch (status?.state) {
    case "running":
      return "live";
    case "starting":
      return "warn";
    case "error":
      return "error";
    default:
      return "idle";
  }
}

function statusLabel(
  status: ConsumeStatus | undefined,
  t: ReturnType<typeof useT>
): string {
  switch (status?.state) {
    case "running":
      return t("consumer.status.running");
    case "starting":
      return t("consumer.status.starting");
    case "stopped":
      return t("status.stopped");
    case "error":
      return t("status.error");
    default:
      return t("status.ready");
  }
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
    <>
      <TextArea
        value={schema}
        onChange={(e) => onSchema(e.target.value)}
        disabled={disabled}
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
          disabled={disabled}
          placeholder={t("consumer.protoTypePlaceholder")}
          className="sl-mono"
        />
      )}
    </>
  );
}

function numOrUndef(v: string): number | undefined {
  const n = Number(v);
  return v.trim() === "" || !Number.isFinite(n) ? undefined : n;
}

function applyColumnFilters(
  messages: ConsumedMessage[],
  filters: ColumnFilters
): ConsumedMessage[] {
  const active = Object.values(filters).some((v) => v.trim() !== "");
  if (!active) {
    return messages;
  }
  const k = filters.key.toLowerCase();
  const v = filters.value.toLowerCase();
  const p = filters.partition.trim();
  const o = filters.offset.trim();
  return messages.filter((m) => {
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

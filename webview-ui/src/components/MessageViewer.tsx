import { useEffect, useMemo, useRef, useState } from "react";
import type {
  ConsumedMessage,
  ConsumeOptions,
  ConsumePosition,
  ConsumeStatus,
  DeserializerId,
} from "../../../shared/message";
import { DESERIALIZER_LABELS } from "../../../shared/message";
import { Button, Select, TextInput } from "./ui";

type PositionType = ConsumePosition["type"];

const DESERIALIZER_IDS: DeserializerId[] = [
  "auto",
  "string",
  "json",
  "hex",
  "base64",
  "avro",
  "protobuf",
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
  onStart: (options: ConsumeOptions) => void;
  onStop: () => void;
  onClear: () => void;
  onBufferLimitChange: (limit: number) => void;
}) {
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

  const [showOther, setShowOther] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [maxWait, setMaxWait] = useState("500");
  const [maxBytes, setMaxBytes] = useState("10485760");
  const [maxPartitionBytes, setMaxPartitionBytes] = useState("1048576");

  const [filters, setFilters] = useState<ColumnFilters>(EMPTY_FILTERS);
  const [selected, setSelected] = useState<ConsumedMessage | undefined>();

  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(480);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Track session timing for the stats bar.
  const [startedAt, setStartedAt] = useState<number | undefined>();
  const [now, setNow] = useState(Date.now());
  const running = status?.state === "running" || status?.state === "starting";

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
    <div className="flex flex-col h-[calc(100vh-3rem)] -m-6">
      <header className="flex items-center justify-between px-4 py-2.5 border-b border-vscode-border">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-sm font-semibold m-0 font-mono truncate">
            {topic}
          </h1>
          <StatusPill status={status} />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={onClear}
            title="Temizle"
            className="text-vscode-desc hover:text-vscode-fg p-1 rounded"
            aria-label="Temizle"
          >
            🗑
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Configuration panel */}
        <aside className="w-[300px] shrink-0 border-r border-vscode-border overflow-y-auto p-4 flex flex-col gap-5">
          <SectionTitle>Configuration</SectionTitle>

          <ConfigGroup label="Key">
            <LabeledSelect
              label="Type"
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
          </ConfigGroup>

          <ConfigGroup label="Value">
            <LabeledSelect
              label="Type"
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
          </ConfigGroup>

          <ConfigGroup label="Range and Filters">
            <LabeledSelect
              label="Start from"
              value={positionType}
              onChange={(v) => setPositionType(v as PositionType)}
              disabled={running}
              options={[
                { value: "latest", label: "Latest" },
                { value: "earliest", label: "Earliest" },
                { value: "offset", label: "Offset" },
                { value: "timestamp", label: "Timestamp" },
              ]}
            />
            {positionType === "offset" && (
              <LabeledInput
                label="Offset"
                type="number"
                value={offsetValue}
                onChange={setOffsetValue}
                disabled={running}
              />
            )}
            {positionType === "timestamp" && (
              <LabeledInput
                label="Zaman"
                type="datetime-local"
                value={timestampValue}
                onChange={setTimestampValue}
                disabled={running}
              />
            )}
            <LabeledInput
              label="Limit"
              type="number"
              value={limit}
              onChange={setLimit}
              disabled={running}
              placeholder="None"
            />
          </ConfigGroup>

          <div className="flex flex-col gap-2">
            <button
              onClick={() => setShowOther((v) => !v)}
              className="flex items-center gap-1 text-xs font-semibold text-vscode-fg"
            >
              <span>{showOther ? "▾" : "▸"}</span> Other
            </button>
            {showOther && (
              <div className="flex flex-col gap-3 pl-1">
                <LabeledInput
                  label="Partitions"
                  type="number"
                  value={partition}
                  onChange={setPartition}
                  disabled={running}
                  placeholder="tümü"
                />
                <LabeledInput
                  label="Buffer (max mesaj)"
                  type="number"
                  value={String(bufferLimit)}
                  onChange={(v) => onBufferLimitChange(Math.max(1, Number(v)))}
                />
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <button
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex items-center gap-1 text-xs font-semibold text-vscode-accent"
            >
              <span>{showAdvanced ? "▾" : "▸"}</span> Advanced Settings
            </button>
            {showAdvanced && (
              <div className="flex flex-col gap-3 pl-1">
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
            )}
          </div>

          <div className="mt-auto pt-2">
            {running ? (
              <Button variant="secondary" onClick={onStop}>
                ◼ Durdur
              </Button>
            ) : (
              <Button onClick={start}>▶ Start Consuming</Button>
            )}
          </div>
        </aside>

        {/* Data panel */}
        <main className="flex-1 min-w-0 flex flex-col">
          <div className="px-4 py-2.5 border-b border-vscode-border flex items-center justify-between">
            <SectionTitle>Data</SectionTitle>
            <span className="text-[11px] text-vscode-desc">
              {filtered.length.toLocaleString()} /{" "}
              {messages.length.toLocaleString()} satır
            </span>
          </div>

          {/* Column headers + per-column filters */}
          <div className="text-xs border-b border-vscode-border">
            <div className="grid grid-cols-[1.5fr_1.3fr_1.3fr_2.5fr_70px_90px] gap-2 px-3 py-1.5 text-vscode-desc font-medium">
              <span>Topic</span>
              <span>Timestamp</span>
              <span>Key</span>
              <span>Value</span>
              <span>Partition</span>
              <span>Offset</span>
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
            className="flex-1 overflow-y-auto"
          >
            {total === 0 ? (
              <div className="text-vscode-desc text-sm p-8 text-center">
                Nothing to show. Soldan ayarları yapıp "Start Consuming" ile
                başlayın.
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
            <span>records: {received.toLocaleString()}</span>
            <span>records size: {formatBytes(totalBytes)}</span>
            <span>records/s: {rate}</span>
            <span>elapsed: {formatElapsed(elapsedMs)}</span>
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

function ConfigGroup({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-semibold text-vscode-fg">{label}</span>
      <div className="flex flex-col gap-2 pl-1">{children}</div>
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
    <label className="grid grid-cols-[70px_1fr] items-center gap-2">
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
    <label className="grid grid-cols-[70px_1fr] items-center gap-2">
      <span className="text-xs text-vscode-desc">{label}</span>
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
  return (
    <div className="flex flex-col gap-2">
      <textarea
        value={schema}
        onChange={(e) => onSchema(e.target.value)}
        disabled={disabled}
        placeholder={
          kind === "avro"
            ? '{"type":"record","name":"...","fields":[...]}'
            : 'syntax = "proto3"; message M { ... }'
        }
        className="bg-vscode-input-bg text-vscode-input-fg border border-vscode-input-border rounded px-2 py-1 text-xs font-mono resize-y min-h-[70px] outline-none focus:border-vscode-accent"
      />
      {kind === "protobuf" && (
        <TextInput
          value={protoType}
          onChange={(e) => onProtoType(e.target.value)}
          disabled={disabled}
          placeholder="Mesaj tipi (örn. paket.Mesaj)"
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
  return (
    <div className="border-t border-vscode-border bg-vscode-input-bg/20 max-h-[40%] overflow-auto">
      <div className="flex items-center justify-between px-4 py-1.5 border-b border-vscode-border">
        <div className="flex items-center gap-4 text-[11px] text-vscode-desc font-mono">
          <span>partition {message.partition}</span>
          <span>offset {message.offset}</span>
          <span>{new Date(Number(message.timestamp)).toLocaleString()}</span>
          <span>{message.size} B</span>
        </div>
        <button
          onClick={onClose}
          className="text-vscode-desc hover:text-vscode-fg"
          aria-label="Kapat"
        >
          ✕
        </button>
      </div>
      <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
        <DetailBlock
          title={`Key (${message.key.format})`}
          text={message.key.text}
          error={message.key.error}
        />
        <DetailBlock
          title={`Value (${message.value.format})`}
          text={message.value.text}
          error={message.value.error}
        />
        {message.headers.length > 0 && (
          <div className="flex flex-col gap-1 lg:col-span-2">
            <span className="text-xs font-semibold text-vscode-desc uppercase tracking-wide">
              Headers
            </span>
            {message.headers.map((h, i) => (
              <div key={i} className="text-xs font-mono break-all">
                <span className="text-vscode-accent">{h.key}</span>: {h.value}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function DetailBlock({
  title,
  text,
  error,
}: {
  title: string;
  text: string | null;
  error?: string;
}) {
  return (
    <div className="flex flex-col gap-1 min-w-0">
      <span className="text-xs font-semibold text-vscode-desc uppercase tracking-wide">
        {title}
      </span>
      {error && (
        <span
          className="text-[11px]"
          style={{ color: "var(--vscode-errorForeground)" }}
        >
          {error}
        </span>
      )}
      <pre className="text-xs font-mono bg-vscode-input-bg/40 border border-vscode-border rounded p-2 m-0 whitespace-pre-wrap break-all">
        {text === null ? "null" : text}
      </pre>
    </div>
  );
}

function StatusPill({ status }: { status?: ConsumeStatus }) {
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
      ? "Canlı"
      : state === "starting"
      ? "Başlıyor"
      : state === "stopped"
      ? "Durduruldu"
      : state === "error"
      ? "Hata"
      : "Hazır";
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

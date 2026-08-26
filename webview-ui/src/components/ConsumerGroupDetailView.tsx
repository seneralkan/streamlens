import { useMemo, useState } from "react";
import type {
  ConsumerGroupDetail,
  ConsumerGroupState,
  GroupActionResult,
  OffsetResetMode,
  OffsetResetPreview,
} from "../../../shared/consumerGroup";
import { vscode } from "../vscode";
import { useT } from "../i18n";
import { Banner, Button, Card, Field, Select, TextInput } from "./ui";
import { LagBars, PartitionOwnershipMatrix } from "./ConsumerGroupViz";

const STATE_COLOR: Record<ConsumerGroupState, string> = {
  Stable: "var(--vscode-charts-green)",
  Empty: "var(--vscode-descriptionForeground)",
  PreparingRebalance: "var(--vscode-charts-yellow)",
  CompletingRebalance: "var(--vscode-charts-yellow)",
  Dead: "var(--vscode-errorForeground)",
  Unknown: "var(--vscode-descriptionForeground)",
};

const MODE_LABEL_KEY: Record<OffsetResetMode, string> = {
  earliest: "group.mode.earliest",
  latest: "group.mode.latest",
  timestamp: "common.timestamp",
  specific: "group.mode.specific",
};

function StateBadge({ state }: { state: ConsumerGroupState }) {
  const color = STATE_COLOR[state];
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full border"
      style={{ borderColor: color, color }}
    >
      <span
        className="w-1.5 h-1.5 rounded-full"
        style={{ backgroundColor: color }}
      />
      {state}
    </span>
  );
}

export default function ConsumerGroupDetailView({
  clusterId,
  groupId,
  detail,
  preview,
  result,
}: {
  clusterId: string;
  groupId: string;
  detail?: ConsumerGroupDetail;
  preview?: OffsetResetPreview;
  result?: GroupActionResult;
}) {
  const t = useT();
  const [showReset, setShowReset] = useState(false);
  const [topic, setTopic] = useState("");
  const [mode, setMode] = useState<OffsetResetMode>("earliest");
  const [timestamp, setTimestamp] = useState("");
  const [offset, setOffset] = useState("");

  const topicsInGroup = useMemo(() => {
    const set = new Set<string>();
    detail?.offsets.forEach((o) => set.add(o.topic));
    return [...set].sort();
  }, [detail]);

  if (!detail || detail.groupId !== groupId) {
    return (
      <div className="text-vscode-desc text-sm">
        {t("group.loading")}
      </div>
    );
  }

  const effectiveTopic = topic || topicsInGroup[0] || "";

  const buildRequest = () => ({
    clusterId,
    groupId,
    topic: effectiveTopic,
    mode,
    timestamp:
      mode === "timestamp" && timestamp
        ? new Date(timestamp).getTime()
        : undefined,
    offset: mode === "specific" ? offset : undefined,
  });

  const refresh = () =>
    vscode.postMessage({
      command: "requestGroupDetail",
      payload: { clusterId, groupId },
    });

  const doPreview = () =>
    vscode.postMessage({
      command: "previewOffsetReset",
      payload: buildRequest(),
    });

  const doApply = () =>
    vscode.postMessage({
      command: "applyOffsetReset",
      payload: buildRequest(),
    });

  const previewMatches =
    preview && preview.groupId === groupId && preview.topic === effectiveTopic;
  const canApply =
    previewMatches && !preview?.blockedReason && (preview?.rows.length ?? 0) > 0;

  return (
    <div className="flex flex-col gap-5 max-w-4xl">
      <header className="flex items-center justify-between border-b border-vscode-border pb-4">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-xl font-semibold m-0 font-mono truncate">
            {detail.groupId}
          </h1>
          <StateBadge state={detail.state} />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="secondary" onClick={refresh}>
            {t("common.refresh")}
          </Button>
          <Button
            variant="secondary"
            onClick={() => setShowReset((v) => !v)}
            disabled={topicsInGroup.length === 0}
          >
            {t("group.resetOffset")}
          </Button>
        </div>
      </header>

      {result && result.groupId === groupId && (
        <Banner ok={result.ok}>{result.message}</Banner>
      )}

      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card title={t("group.state")} value={detail.state} />
        <Card title={t("group.member")} value={detail.members.length} />
        <Card title={t("group.totalLag")} value={detail.totalLag.toLocaleString()} />
        <Card title={t("common.protocol")} value={detail.protocol || "—"} />
      </section>

      {detail.hasActiveMembers && (
        <p className="text-[11px] text-vscode-desc m-0">
          {t("group.activeWarning", {
            state: detail.state,
            count: detail.members.length,
          })}
        </p>
      )}

      {showReset && topicsInGroup.length > 0 && (
        <section className="border border-vscode-border rounded-lg p-4 flex flex-col gap-4">
          <h2 className="text-sm font-semibold m-0">{t("group.resetOffset")}</h2>
          <div className="grid grid-cols-2 gap-4">
            <Field label={t("common.topic")}>
              <Select
                value={effectiveTopic}
                onChange={(e) => setTopic(e.target.value)}
              >
                {topicsInGroup.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("group.mode")}>
              <Select
                value={mode}
                onChange={(e) => setMode(e.target.value as OffsetResetMode)}
              >
                {(Object.keys(MODE_LABEL_KEY) as OffsetResetMode[]).map((m) => (
                  <option key={m} value={m}>
                    {t(MODE_LABEL_KEY[m])}
                  </option>
                ))}
              </Select>
            </Field>
            {mode === "timestamp" && (
              <Field label={t("group.time")} hint={t("group.localTime")}>
                <TextInput
                  type="datetime-local"
                  value={timestamp}
                  onChange={(e) => setTimestamp(e.target.value)}
                />
              </Field>
            )}
            {mode === "specific" && (
              <Field label={t("common.offset")} hint={t("group.offsetHint")}>
                <TextInput
                  type="number"
                  min={0}
                  value={offset}
                  onChange={(e) => setOffset(e.target.value)}
                />
              </Field>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={doPreview}>
              {t("group.preview")}
            </Button>
            <Button onClick={doApply} disabled={!canApply}>
              {t("group.apply")}
            </Button>
          </div>

          {previewMatches && preview?.blockedReason && (
            <Banner ok={false}>{preview.blockedReason}</Banner>
          )}

          {previewMatches && !preview?.blockedReason && preview && (
            <div className="flex flex-col gap-2">
              <span className="text-xs text-vscode-desc">
                {t("group.previewCount", { count: preview.rows.length })}
              </span>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="text-left text-vscode-desc border-b border-vscode-border">
                      <th className="py-2 pr-4 font-medium">{t("common.partition")}</th>
                      <th className="py-2 pr-4 font-medium">{t("group.current")}</th>
                      <th className="py-2 font-medium">{t("group.target")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((r) => (
                      <tr
                        key={r.partition}
                        className="border-b border-vscode-border/50"
                      >
                        <td className="py-2 pr-4 font-mono">{r.partition}</td>
                        <td className="py-2 pr-4 font-mono">
                          {r.currentOffset ?? "—"}
                        </td>
                        <td className="py-2 font-mono text-vscode-accent">
                          {r.targetOffset}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      <PartitionOwnershipMatrix detail={detail} />

      <LagBars detail={detail} />

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold m-0 text-vscode-desc uppercase tracking-wide">
          {t("group.partitionLag")}
        </h2>
        {detail.offsets.length === 0 ? (
          <p className="text-vscode-desc text-sm m-0">
            {t("group.noCommittedOffsets")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="text-left text-vscode-desc border-b border-vscode-border">
                  <th className="py-2 pr-4 font-medium">{t("common.topic")}</th>
                  <th className="py-2 pr-4 font-medium">{t("common.partition")}</th>
                  <th className="py-2 pr-4 font-medium">{t("group.committed")}</th>
                  <th className="py-2 pr-4 font-medium">{t("group.end")}</th>
                  <th className="py-2 pr-4 font-medium">{t("group.lag")}</th>
                  <th className="py-2 font-medium">{t("group.member")}</th>
                </tr>
              </thead>
              <tbody>
                {detail.offsets.map((o) => (
                  <tr
                    key={`${o.topic}/${o.partition}`}
                    className="border-b border-vscode-border/50 hover:bg-vscode-list-hover"
                  >
                    <td className="py-2 pr-4 font-mono">{o.topic}</td>
                    <td className="py-2 pr-4 font-mono">{o.partition}</td>
                    <td className="py-2 pr-4 font-mono">
                      {o.committedOffset ?? "—"}
                    </td>
                    <td className="py-2 pr-4 font-mono">{o.endOffset}</td>
                    <td
                      className="py-2 pr-4 font-mono"
                      style={
                        o.lag && o.lag > 0
                          ? { color: "var(--vscode-charts-yellow)" }
                          : undefined
                      }
                    >
                      {o.lag == null ? "—" : o.lag.toLocaleString()}
                    </td>
                    <td className="py-2 font-mono text-xs text-vscode-desc break-all">
                      {o.clientId ?? o.memberId ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {detail.members.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold m-0 text-vscode-desc uppercase tracking-wide">
            {t("group.members")}
          </h2>
          <div className="flex flex-col gap-2">
            {detail.members.map((m) => (
              <div
                key={m.memberId}
                className="border border-vscode-border rounded p-3 flex flex-col gap-1"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm">{m.clientId}</span>
                  <span className="text-xs text-vscode-desc">
                    {m.clientHost}
                  </span>
                </div>
                <span className="text-xs text-vscode-desc font-mono break-all">
                  {m.memberId}
                </span>
                <div className="text-xs text-vscode-desc">
                  {m.assignments.length === 0
                    ? t("group.noAssignments")
                    : m.assignments
                        .map(
                          (a) =>
                            `${a.topic}: [${a.partitions.join(", ")}]`
                        )
                        .join("  ·  ")}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

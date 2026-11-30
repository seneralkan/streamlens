import { useMemo, useState } from "react";
import type {
  ConsumerGroupDetail,
  ConsumerGroupState,
  GroupActionResult,
  GroupPartitionOffset,
  OffsetResetMode,
  OffsetResetPreview,
} from "../../../shared/consumerGroup";
import { vscode } from "../vscode";
import { useT } from "../i18n";
import {
  Banner,
  Button,
  EmptyState,
  Field,
  IconButton,
  Loading,
  Notice,
  PageHeader,
  Properties,
  Section,
  Select,
  StatusDot,
  TextInput,
  type Tone,
} from "./ui";

const STATE_TONE: Record<ConsumerGroupState, Tone> = {
  Stable: "ok",
  Empty: "idle",
  PreparingRebalance: "warn",
  CompletingRebalance: "warn",
  Dead: "error",
  Unknown: "idle",
};

const MODE_LABEL_KEY: Record<OffsetResetMode, string> = {
  earliest: "group.mode.earliest",
  latest: "group.mode.latest",
  timestamp: "common.timestamp",
  specific: "group.mode.specific",
};

/** Member colors, taken from the theme's chart palette. */
const MEMBER_COLORS = [
  "var(--vscode-charts-blue)",
  "var(--vscode-charts-purple)",
  "var(--vscode-charts-orange)",
  "var(--vscode-charts-green)",
  "var(--vscode-charts-yellow)",
  "var(--vscode-charts-red)",
];

/** Groups partition offsets by topic, preserving sorted partition order. */
function byTopic(
  offsets: GroupPartitionOffset[]
): { topic: string; rows: GroupPartitionOffset[]; lag: number }[] {
  const map = new Map<string, GroupPartitionOffset[]>();
  for (const o of offsets) {
    const arr = map.get(o.topic) ?? [];
    arr.push(o);
    map.set(o.topic, arr);
  }
  return [...map.entries()]
    .map(([topic, rows]) => ({
      topic,
      rows: [...rows].sort((a, b) => a.partition - b.partition),
      lag: rows.reduce((sum, r) => sum + (r.lag ?? 0), 0),
    }))
    .sort((a, b) => a.topic.localeCompare(b.topic));
}

/** Lag severity color from the lag / partition-range ratio. */
function lagColor(lag: number, range: number): string {
  if (lag <= 0) {
    return "var(--sl-ok)";
  }
  const ratio = range > 0 ? lag / range : 1;
  if (ratio < 0.25) {
    return "var(--vscode-charts-blue)";
  }
  if (ratio < 0.6) {
    return "var(--sl-warn)";
  }
  return "var(--sl-error)";
}

/** Thin progress bar: consumed range as track, remaining lag tinted. */
function LagBar({ row }: { row: GroupPartitionOffset }) {
  const t = useT();
  const low = Number(row.startOffset);
  const high = Number(row.endOffset);
  const committed = row.committedOffset == null ? low : Number(row.committedOffset);
  const range = Math.max(0, high - low);
  const lag = row.lag ?? range;
  const consumedPct = range > 0 ? (Math.max(0, committed - low) / range) * 100 : 0;
  const lagPct = range > 0 ? (lag / range) * 100 : lag > 0 ? 100 : 0;
  return (
    <div
      className="h-1.5 w-full min-w-[80px] rounded-sm overflow-hidden flex"
      style={{
        background: "color-mix(in srgb, var(--vscode-foreground) 10%, transparent)",
      }}
      title={t("group.lagBarTooltip", {
        committed: row.committedOffset ?? "—",
        end: row.endOffset,
        lag,
      })}
    >
      <div
        style={{
          width: `${consumedPct}%`,
          background: "color-mix(in srgb, var(--vscode-foreground) 30%, transparent)",
        }}
      />
      <div style={{ width: `${lagPct}%`, background: lagColor(lag, range) }} />
    </div>
  );
}

function Swatch({ color }: { color?: string }) {
  return (
    <span
      className="inline-block w-2.5 h-2.5 rounded-sm shrink-0"
      style={{
        background: color ?? "transparent",
        border: color ? undefined : "1px dashed var(--sl-border)",
      }}
    />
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

  const topics = useMemo(() => byTopic(detail?.offsets ?? []), [detail]);
  const topicsInGroup = useMemo(() => topics.map((g) => g.topic), [topics]);

  const members = useMemo(() => {
    const color = new Map<string, string>();
    const client = new Map<string, string>();
    detail?.members.forEach((m, i) => {
      color.set(m.memberId, MEMBER_COLORS[i % MEMBER_COLORS.length]);
      client.set(m.memberId, m.clientId);
    });
    return { color, client };
  }, [detail]);

  if (!detail || detail.groupId !== groupId) {
    return <Loading label={t("group.loading")} />;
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

  const previewMatches =
    preview && preview.groupId === groupId && preview.topic === effectiveTopic;
  const canApply =
    previewMatches && !preview?.blockedReason && (preview?.rows.length ?? 0) > 0;

  return (
    <div className="h-full overflow-y-auto">
      <PageHeader
        icon="organization"
        kind={t("group.kind")}
        title={detail.groupId}
        mono
        status={<StatusDot tone={STATE_TONE[detail.state]} label={detail.state} />}
        actions={
          <>
            <IconButton icon="refresh" label={t("common.refresh")} onClick={refresh} />
            <Button
              variant="secondary"
              icon="history"
              onClick={() => setShowReset((v) => !v)}
              disabled={topicsInGroup.length === 0}
            >
              {t("group.resetOffset")}
            </Button>
          </>
        }
      >
        <Properties
          items={[
            { label: t("group.members"), value: detail.members.length },
            { label: t("group.totalLag"), value: detail.totalLag.toLocaleString() },
            { label: t("group.topics"), value: topicsInGroup.length },
            { label: t("common.protocol"), value: detail.protocol || "—" },
          ]}
        />
      </PageHeader>

      <div className="px-5 pb-8 flex flex-col gap-6">
        {result && result.groupId === groupId && (
          <Banner ok={result.ok}>{result.message}</Banner>
        )}

        {showReset && topicsInGroup.length > 0 && (
          <section
            className="flex flex-col gap-3 p-4 rounded-sm border border-vscode-border-subtle"
            style={{ background: "var(--vscode-editorWidget-background)" }}
          >
            <div className="flex items-center justify-between">
              <h2 className="sl-h2">{t("group.resetOffset")}</h2>
              <IconButton
                icon="close"
                label={t("common.close")}
                onClick={() => setShowReset(false)}
              />
            </div>
            {detail.hasActiveMembers && (
              <Notice tone="warning">
                {t("group.activeWarning", {
                  state: detail.state,
                  count: detail.members.length,
                })}
              </Notice>
            )}
            <div className="flex items-end gap-3 flex-wrap">
              <Field label={t("common.topic")} className="min-w-[200px]">
                <Select
                  value={effectiveTopic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="sl-mono"
                >
                  {topicsInGroup.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t("group.mode")} className="min-w-[160px]">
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
                <Field label={`${t("group.time")} (${t("group.localTime")})`}>
                  <TextInput
                    type="datetime-local"
                    value={timestamp}
                    onChange={(e) => setTimestamp(e.target.value)}
                  />
                </Field>
              )}
              {mode === "specific" && (
                <Field label={t("common.offset")}>
                  <TextInput
                    type="number"
                    min={0}
                    value={offset}
                    title={t("group.offsetHint")}
                    onChange={(e) => setOffset(e.target.value)}
                    className="w-32"
                  />
                </Field>
              )}
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  onClick={() =>
                    vscode.postMessage({
                      command: "previewOffsetReset",
                      payload: buildRequest(),
                    })
                  }
                >
                  {t("group.preview")}
                </Button>
                <Button
                  onClick={() =>
                    vscode.postMessage({
                      command: "applyOffsetReset",
                      payload: buildRequest(),
                    })
                  }
                  disabled={!canApply}
                >
                  {t("group.apply")}
                </Button>
              </div>
            </div>
            {mode === "specific" && (
              <span className="sl-field-hint">{t("group.offsetHint")}</span>
            )}

            {previewMatches && preview?.blockedReason && (
              <Notice tone="error">{preview.blockedReason}</Notice>
            )}
            {previewMatches && !preview?.blockedReason && preview && (
              <div className="flex flex-col gap-1">
                <span className="text-xs text-vscode-desc">
                  {t("group.previewCount", { count: preview.rows.length })}
                </span>
                <table className="sl-table">
                  <thead>
                    <tr>
                      <th>{t("common.partition")}</th>
                      <th className="num">{t("group.current")}</th>
                      <th className="num">{t("group.target")}</th>
                    </tr>
                  </thead>
                  <tbody className="sl-mono">
                    {preview.rows.map((r) => (
                      <tr key={r.partition}>
                        <td>{r.partition}</td>
                        <td className="num">{r.currentOffset ?? "—"}</td>
                        <td
                          className="num"
                          style={{ color: "var(--vscode-textLink-foreground)" }}
                        >
                          {r.targetOffset}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        <Section title={t("consumer.partitions")} count={detail.offsets.length}>
          {detail.offsets.length === 0 ? (
            <EmptyState icon="list-unordered">
              {t("group.noCommittedOffsets")}
            </EmptyState>
          ) : (
            <table className="sl-table">
              <thead>
                <tr>
                  <th className="w-24">{t("common.partition")}</th>
                  <th>{t("group.owner")}</th>
                  <th className="num">{t("group.committed")}</th>
                  <th className="num">{t("group.end")}</th>
                  <th className="num">{t("group.lag")}</th>
                  <th className="w-[22%]">{t("group.progress")}</th>
                </tr>
              </thead>
              {topics.map((g) => (
                <tbody key={g.topic}>
                  <tr className="group-row">
                    <td colSpan={6}>
                      <span className="flex items-center gap-3">
                        <span className="sl-mono font-semibold">{g.topic}</span>
                        <span className="text-xs text-vscode-desc">
                          {t("group.topicLag", { lag: g.lag.toLocaleString() })}
                        </span>
                      </span>
                    </td>
                  </tr>
                  {g.rows.map((o) => {
                    const owner = o.memberId
                      ? members.client.get(o.memberId) ?? o.clientId
                      : o.clientId;
                    return (
                      <tr key={`${o.topic}/${o.partition}`}>
                        <td className="sl-mono">{o.partition}</td>
                        <td>
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <Swatch
                              color={o.memberId ? members.color.get(o.memberId) : undefined}
                            />
                            {owner ? (
                              <span className="sl-mono truncate">{owner}</span>
                            ) : (
                              <span className="text-vscode-desc">
                                {t("group.unassigned")}
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="num sl-mono">{o.committedOffset ?? "—"}</td>
                        <td className="num sl-mono">{o.endOffset}</td>
                        <td
                          className="num sl-mono"
                          style={o.lag && o.lag > 0 ? { color: "var(--sl-warn)" } : undefined}
                        >
                          {o.lag == null ? "—" : o.lag.toLocaleString()}
                        </td>
                        <td>
                          <LagBar row={o} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          )}
        </Section>

        <Section title={t("group.members")} count={detail.members.length}>
          {detail.members.length === 0 ? (
            <EmptyState icon="person">{t("group.noMembers")}</EmptyState>
          ) : (
            <table className="sl-table">
              <thead>
                <tr>
                  <th>{t("group.client")}</th>
                  <th>{t("overview.host")}</th>
                  <th>{t("group.assigned")}</th>
                  <th>{t("group.memberId")}</th>
                </tr>
              </thead>
              <tbody>
                {detail.members.map((m) => (
                  <tr key={m.memberId}>
                    <td>
                      <span className="inline-flex items-center gap-2">
                        <Swatch color={members.color.get(m.memberId)} />
                        <span className="sl-mono">{m.clientId}</span>
                      </span>
                    </td>
                    <td className="sl-mono text-vscode-desc">{m.clientHost}</td>
                    <td className="sl-mono">
                      {m.assignments.length === 0 ? (
                        <span className="text-vscode-desc">
                          {t("group.noAssignments")}
                        </span>
                      ) : (
                        m.assignments
                          .map((a) => `${a.topic} [${a.partitions.join(", ")}]`)
                          .join("  ")
                      )}
                    </td>
                    <td
                      className="sl-mono text-vscode-desc max-w-[260px] truncate"
                      title={m.memberId}
                    >
                      {m.memberId}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
      </div>
    </div>
  );
}

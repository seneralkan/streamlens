import { useMemo } from "react";
import type {
  ConsumerGroupDetail,
  GroupPartitionOffset,
} from "../../../shared/consumerGroup";
import { useT } from "../i18n";

/** Stable palette pulled from VS Code chart theme colors. */
const CHART_COLORS = [
  "var(--vscode-charts-blue)",
  "var(--vscode-charts-green)",
  "var(--vscode-charts-orange)",
  "var(--vscode-charts-purple)",
  "var(--vscode-charts-red)",
  "var(--vscode-charts-yellow)",
  "var(--vscode-charts-foreground)",
];

/** Assigns each member a stable color by its position in the member list. */
function useMemberColors(detail: ConsumerGroupDetail): Map<string, string> {
  return useMemo(() => {
    const map = new Map<string, string>();
    detail.members.forEach((m, i) => {
      map.set(m.memberId, CHART_COLORS[i % CHART_COLORS.length]);
    });
    return map;
  }, [detail.members]);
}

/** Groups partition offsets by topic, preserving sorted partition order. */
function byTopic(
  offsets: GroupPartitionOffset[]
): { topic: string; rows: GroupPartitionOffset[] }[] {
  const map = new Map<string, GroupPartitionOffset[]>();
  for (const o of offsets) {
    const arr = map.get(o.topic) ?? [];
    arr.push(o);
    map.set(o.topic, arr);
  }
  return [...map.entries()]
    .map(([topic, rows]) => ({
      topic,
      rows: rows.sort((a, b) => a.partition - b.partition),
    }))
    .sort((a, b) => a.topic.localeCompare(b.topic));
}

/** Picks a lag severity color from the lag / partition-range ratio. */
function lagColor(lag: number, range: number): string {
  if (lag <= 0) {
    return "var(--vscode-charts-green)";
  }
  const ratio = range > 0 ? lag / range : 1;
  if (ratio < 0.25) {
    return "var(--vscode-charts-blue)";
  }
  if (ratio < 0.6) {
    return "var(--vscode-charts-yellow)";
  }
  return "var(--vscode-charts-red)";
}

/**
 * Matrix showing which partition is owned by which client, grouped by topic.
 * Each partition renders as a chip tinted with its owner's color; a legend
 * maps colors to client ids.
 */
export function PartitionOwnershipMatrix({
  detail,
}: {
  detail: ConsumerGroupDetail;
}) {
  const t = useT();
  const colors = useMemberColors(detail);
  const clientOf = useMemo(() => {
    const m = new Map<string, string>();
    detail.members.forEach((mem) => m.set(mem.memberId, mem.clientId));
    return m;
  }, [detail.members]);
  const topics = useMemo(() => byTopic(detail.offsets), [detail.offsets]);

  if (topics.length === 0) {
    return null;
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold m-0 text-vscode-desc uppercase tracking-wide">
        {t("group.ownership")}
      </h2>

      {detail.members.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          {detail.members.map((m) => (
            <span key={m.memberId} className="flex items-center gap-1.5 text-xs">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: colors.get(m.memberId) }}
              />
              <span className="font-mono">{m.clientId}</span>
              <span className="text-vscode-desc">{m.clientHost}</span>
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-3">
        {topics.map(({ topic, rows }) => (
          <div key={topic} className="flex flex-col gap-1.5">
            <span className="text-xs font-mono text-vscode-desc">{topic}</span>
            <div className="flex flex-wrap gap-1.5">
              {rows.map((o) => {
                const color = o.memberId ? colors.get(o.memberId) : undefined;
                const owned = Boolean(color);
                return (
                  <span
                    key={o.partition}
                    title={
                      o.memberId
                        ? `P${o.partition} · ${clientOf.get(o.memberId) ?? ""}`
                        : t("group.unassigned")
                    }
                    className="inline-flex items-center justify-center min-w-[2.25rem] h-7 px-2 rounded-md text-xs font-mono border"
                    style={{
                      color: owned ? color : "var(--vscode-descriptionForeground)",
                      borderColor: owned
                        ? color
                        : "var(--vscode-panel-border)",
                      backgroundColor: owned
                        ? "color-mix(in srgb, currentColor 14%, transparent)"
                        : "transparent",
                    }}
                  >
                    {o.partition}
                  </span>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Per-partition lag bars. Each bar spans the partition's [start, end] range:
 * the consumed portion (start → committed) is muted, the remaining lag portion
 * (committed → end) is tinted by severity. Uncommitted partitions render as a
 * full-width lag bar.
 */
export function LagBars({ detail }: { detail: ConsumerGroupDetail }) {
  const t = useT();
  const topics = useMemo(() => byTopic(detail.offsets), [detail.offsets]);

  if (topics.length === 0) {
    return null;
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold m-0 text-vscode-desc uppercase tracking-wide">
        {t("group.lagByOffset")}
      </h2>
      <div className="flex flex-col gap-3">
        {topics.map(({ topic, rows }) => (
          <div key={topic} className="flex flex-col gap-2">
            <span className="text-xs font-mono text-vscode-desc">{topic}</span>
            {rows.map((o) => {
              const low = Number(o.startOffset);
              const high = Number(o.endOffset);
              const committed =
                o.committedOffset == null ? low : Number(o.committedOffset);
              const range = Math.max(0, high - low);
              const consumed = Math.max(0, committed - low);
              const lag = o.lag ?? range;
              const consumedPct = range > 0 ? (consumed / range) * 100 : 0;
              const lagPct = range > 0 ? (lag / range) * 100 : lag > 0 ? 100 : 0;
              const color = lagColor(lag, range);
              return (
                <div
                  key={o.partition}
                  className="flex items-center gap-3"
                  title={t("group.lagBarTooltip", {
                    committed: o.committedOffset ?? "—",
                    end: o.endOffset,
                    lag,
                  })}
                >
                  <span className="w-8 shrink-0 text-xs font-mono text-vscode-desc text-right">
                    P{o.partition}
                  </span>
                  <div className="flex-1 h-4 rounded bg-vscode-border/40 overflow-hidden flex min-w-0">
                    <div
                      className="h-full"
                      style={{
                        width: `${consumedPct}%`,
                        backgroundColor: "var(--vscode-charts-foreground)",
                        opacity: 0.35,
                      }}
                    />
                    <div
                      className="h-full"
                      style={{ width: `${lagPct}%`, backgroundColor: color }}
                    />
                  </div>
                  <span
                    className="w-24 shrink-0 text-xs font-mono text-right"
                    style={{ color: lag > 0 ? color : "var(--vscode-descriptionForeground)" }}
                  >
                    {lag.toLocaleString()} {t("group.lag").toLowerCase()}
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

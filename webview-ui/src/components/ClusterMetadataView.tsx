import type { ClusterMetadata, QuorumNode } from "../../../shared/cluster";
import { vscode } from "../vscode";
import { useT } from "../i18n";
import { formatElapsed } from "../format";
import {
  EmptyState,
  IconButton,
  Loading,
  Notice,
  PageHeader,
  Properties,
  Section,
  StatusDot,
  Tag,
  type Tone,
} from "./ui";

/** A voter/observer whose last fetch trails the freshest one by more than this is stale. */
const STALE_MS = 5000;

/** Read-only control plane: KRaft/ZooKeeper mode, metadata quorum and finalized features. */
export default function ClusterMetadataView({
  clusterId,
  metadata,
}: {
  clusterId: string;
  metadata?: ClusterMetadata;
}) {
  const t = useT();

  if (!metadata || metadata.clusterId !== clusterId) {
    return <Loading label={t("metadata.loading")} />;
  }

  const refresh = () =>
    vscode.postMessage({ command: "requestMetadata", payload: { clusterId } });
  const { quorum } = metadata;
  // Staleness is measured against the freshest fetch so broker/client clock skew doesn't matter.
  const newest = Math.max(0, ...(quorum?.nodes.map((n) => n.lastFetchTimestamp ?? 0) ?? []));
  const health = (n: QuorumNode): { tone: Tone; label: string } => {
    const behind = n.lastFetchTimestamp ? newest - n.lastFetchTimestamp : 0;
    if (behind > STALE_MS) return { tone: "error", label: t("metadata.stale") };
    if (n.lag > 0) return { tone: "warn", label: t("metadata.lagging") };
    return { tone: "ok", label: t("metadata.inSync") };
  };
  const ago = (ts?: number) => (ts ? t("metadata.ago", { time: formatElapsed(Math.max(0, newest - ts)) }) : "—");

  return (
    <div className="h-full overflow-y-auto">
      <PageHeader
        icon="type-hierarchy"
        kind={t("metadata.kind")}
        title={t("metadata.title")}
        actions={<IconButton icon="refresh" label={t("common.refresh")} onClick={refresh} />}
      >
        <Properties
          items={[
            {
              label: t("metadata.mode"),
              value: (
                <span title={metadata.evidence.map((e) => t(`metadata.evidence.${e}`)).join("\n")}>
                  {t(`metadata.mode.${metadata.mode}`)}
                </span>
              ),
            },
            {
              label: t("overview.controller"),
              value: metadata.controllerId != null ? `#${metadata.controllerId}` : "—",
            },
            !!quorum && { label: t("metadata.leaderEpoch"), value: quorum.leaderEpoch },
            !!quorum && { label: t("metadata.highWatermark"), value: quorum.highWatermark, mono: true },
            { label: t("metadata.fetchedAt"), value: new Date(metadata.fetchedAt).toLocaleTimeString() },
          ]}
        />
      </PageHeader>

      <div className="px-5 pb-8 flex flex-col gap-4 max-w-5xl">
        {metadata.mode === "zookeeper" && (
          <Notice tone="warning" title={t("metadata.zkTitle")}>
            {t("metadata.zkBody")}
          </Notice>
        )}
        {metadata.mode === "unknown" && metadata.evidence.length > 1 && (
          <Notice tone="info">{t("metadata.mixed")}</Notice>
        )}
        {metadata.quorumStatus === "unauthorized" && (
          <Notice tone="warning" title={t("metadata.unauthorizedTitle")}>
            {t("metadata.unauthorized")}
          </Notice>
        )}
        {metadata.quorumStatus === "error" && (
          <Notice tone="error" title={t("metadata.loadError")}>
            {metadata.error}
          </Notice>
        )}

        {quorum && (
          <Section title={t("metadata.quorum")} count={quorum.nodes.length}>
            <table className="sl-table">
              <thead>
                <tr>
                  <th className="w-20">{t("overview.nodeId")}</th>
                  <th>{t("overview.role")}</th>
                  <th>{t("metadata.state")}</th>
                  <th className="text-right">{t("metadata.logEndOffset")}</th>
                  <th className="text-right">{t("metadata.lag")}</th>
                  <th>{t("metadata.lastFetch")}</th>
                  <th>{t("metadata.lastCaughtUp")}</th>
                  <th>{t("metadata.endpoints")}</th>
                </tr>
              </thead>
              <tbody>
                {quorum.nodes.map((n) => {
                  const h = health(n);
                  return (
                    <tr key={n.nodeId}>
                      <td className="sl-mono">{n.nodeId}</td>
                      <td>
                        <span className="inline-flex items-center gap-1.5">
                          {t(`metadata.role.${n.role}`)}
                          {n.nodeId === quorum.leaderId && <Tag>{t("metadata.leader")}</Tag>}
                          {n.voter && n.nodeId !== quorum.leaderId && <Tag>{t("metadata.voter")}</Tag>}
                        </span>
                      </td>
                      <td>
                        <StatusDot tone={h.tone} label={h.label} />
                      </td>
                      <td className="sl-mono text-right">{n.logEndOffset}</td>
                      <td className="sl-mono text-right">{n.lag}</td>
                      <td>{ago(n.lastFetchTimestamp)}</td>
                      <td>{ago(n.lastCaughtUpTimestamp)}</td>
                      <td className="sl-mono">
                        {n.endpoints?.join(", ") ?? (n.voter ? t("metadata.notExposed") : "—")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Section>
        )}

        <Section title={t("metadata.features")} count={metadata.features.length}>
          {metadata.features.length === 0 ? (
            <EmptyState icon="versions">{t("metadata.noFeatures")}</EmptyState>
          ) : (
            <table className="sl-table">
              <thead>
                <tr>
                  <th>{t("metadata.feature")}</th>
                  <th className="text-right">{t("metadata.minVersion")}</th>
                  <th className="text-right">{t("metadata.maxVersion")}</th>
                </tr>
              </thead>
              <tbody>
                {metadata.features.map((f) => (
                  <tr key={f.name}>
                    <td className="sl-mono">{f.name}</td>
                    <td className="sl-mono text-right">{f.minVersion}</td>
                    <td className="sl-mono text-right">{f.maxVersion}</td>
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

import type { ClusterOverview } from "../../../shared/cluster";
import { vscode } from "../vscode";
import { useT } from "../i18n";
import { Button, Card, StatusBadge } from "./ui";

export default function ClusterOverviewView({
  overview,
}: {
  overview?: ClusterOverview;
}) {
  const t = useT();

  if (!overview) {
    return (
      <div className="flex items-center gap-2 text-vscode-desc text-sm">
        <span className="inline-block w-3 h-3 rounded-full border-2 border-vscode-border border-t-vscode-accent animate-spin" />
        {t("overview.loading")}
      </div>
    );
  }

  const connected = overview.status === "connected";
  const statusAccent = connected
    ? "var(--vscode-charts-green)"
    : overview.status === "error"
    ? "var(--vscode-errorForeground)"
    : "var(--vscode-descriptionForeground)";

  return (
    <div className="flex flex-col gap-6 max-w-3xl">
      {/* Hero header */}
      <header className="relative overflow-hidden rounded-xl border border-vscode-border-strong bg-vscode-surface-raised p-5">
        <span
          className="absolute left-0 top-0 h-full w-1.5"
          style={{ backgroundColor: statusAccent }}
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
              🗄
            </span>
            <div className="min-w-0">
              <h1 className="text-xl font-semibold m-0 truncate">
                {overview.name}
              </h1>
              <div className="mt-1">
                <StatusBadge status={overview.status} />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="secondary"
              onClick={() =>
                vscode.postMessage({
                  command: "requestOverview",
                  payload: { clusterId: overview.id },
                })
              }
            >
              {t("common.refresh")}
            </Button>
            {connected ? (
              <Button
                variant="secondary"
                onClick={() =>
                  vscode.postMessage({
                    command: "disconnectCluster",
                    payload: { clusterId: overview.id },
                  })
                }
              >
                {t("overview.disconnect")}
              </Button>
            ) : (
              <Button
                onClick={() =>
                  vscode.postMessage({
                    command: "connectCluster",
                    payload: { clusterId: overview.id },
                  })
                }
              >
                {t("overview.connect")}
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() =>
                vscode.postMessage({
                  command: "editCluster",
                  payload: { clusterId: overview.id },
                })
              }
            >
              {t("common.edit")}
            </Button>
          </div>
        </div>
        {overview.connectedSince && (
          <p className="text-vscode-desc text-xs m-0 mt-3">
            {t("overview.connectedSince", {
              time: new Date(overview.connectedSince).toLocaleString(),
            })}
          </p>
        )}
      </header>

      {overview.error && (
        <div
          className="text-sm rounded-md px-3 py-2 border flex items-start gap-2"
          style={{
            borderColor: "var(--vscode-errorForeground)",
            color: "var(--vscode-errorForeground)",
          }}
        >
          <span aria-hidden="true">⚠</span>
          <span className="break-words">{overview.error}</span>
        </div>
      )}

      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card
          title={t("common.broker")}
          value={overview.brokers.length}
          icon="🖥"
          accent="var(--vscode-charts-blue)"
        />
        <Card
          title={t("overview.controller")}
          value={
            overview.controllerId != null ? `#${overview.controllerId}` : "—"
          }
          icon="⭐"
          accent="var(--vscode-charts-yellow)"
        />
        <Card
          title={t("common.protocol")}
          value={overview.securityProtocol}
          icon="🔒"
          accent="var(--vscode-charts-green)"
        />
        <Card
          title={t("overview.clusterId")}
          value={overview.clusterId ?? "—"}
          icon="🆔"
          accent="var(--vscode-charts-purple)"
        />
      </section>

      <section className="rounded-xl border border-vscode-border-strong bg-vscode-surface-raised overflow-hidden">
        <div className="px-4 py-2.5 border-b border-vscode-border-subtle flex items-center justify-between">
          <h2 className="text-sm font-semibold m-0 text-vscode-heading-fg">
            {t("overview.brokers")}
          </h2>
          <span className="text-[11px] text-vscode-desc">
            {overview.brokers.length}
          </span>
        </div>
        {overview.brokers.length === 0 ? (
          <p className="text-vscode-desc text-sm m-0 px-4 py-6 text-center">
            {connected ? t("overview.noBrokers") : t("overview.notConnected")}
          </p>
        ) : (
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-left text-vscode-desc bg-vscode-surface">
                <th className="py-2 px-4 font-medium">{t("overview.nodeId")}</th>
                <th className="py-2 px-4 font-medium">{t("overview.host")}</th>
                <th className="py-2 px-4 font-medium">{t("overview.port")}</th>
                <th className="py-2 px-4 font-medium text-right">
                  {t("overview.role")}
                </th>
              </tr>
            </thead>
            <tbody>
              {overview.brokers.map((b) => (
                <tr
                  key={b.nodeId}
                  className="border-t border-vscode-border-subtle hover:bg-vscode-surface-hover transition-colors"
                >
                  <td className="py-2 px-4 font-mono">{b.nodeId}</td>
                  <td className="py-2 px-4 font-mono">{b.host}</td>
                  <td className="py-2 px-4 font-mono">{b.port}</td>
                  <td className="py-2 px-4 text-right">
                    {b.isController ? (
                      <span
                        className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border"
                        style={{
                          borderColor: "var(--vscode-charts-yellow)",
                          color: "var(--vscode-charts-yellow)",
                        }}
                      >
                        ⭐ {t("overview.roleController")}
                      </span>
                    ) : (
                      <span className="text-[11px] text-vscode-desc">
                        {t("overview.roleBroker")}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <footer className="flex items-center justify-center pt-1">
        <a
          href="https://buymeacoffee.com/seneralkan"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-full border no-underline transition-colors"
          style={{
            borderColor: "var(--vscode-charts-yellow)",
            color: "var(--vscode-charts-yellow)",
          }}
        >
          <span aria-hidden="true">☕</span>
          {t("overview.support")}
        </a>
      </footer>
    </div>
  );
}

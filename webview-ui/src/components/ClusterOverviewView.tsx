import type { ClusterOverview } from "../../../shared/cluster";
import { vscode } from "../vscode";
import { useT } from "../i18n";
import {
  Button,
  EmptyState,
  Icon,
  IconButton,
  Loading,
  Notice,
  PageHeader,
  Properties,
  Section,
  StatusBadge,
} from "./ui";

export default function ClusterOverviewView({
  overview,
}: {
  overview?: ClusterOverview;
}) {
  const t = useT();

  if (!overview) {
    return <Loading label={t("overview.loading")} />;
  }

  const connected = overview.status === "connected";
  const post = (
    command: "requestOverview" | "connectCluster" | "disconnectCluster" | "editCluster"
  ) => vscode.postMessage({ command, payload: { clusterId: overview.id } });

  return (
    <div className="h-full overflow-y-auto">
      <PageHeader
        icon="server-environment"
        kind={t("overview.kind")}
        title={overview.name}
        status={<StatusBadge status={overview.status} />}
        actions={
          <>
            <IconButton
              icon="refresh"
              label={t("common.refresh")}
              onClick={() => post("requestOverview")}
            />
            <IconButton
              icon="edit"
              label={t("common.edit")}
              onClick={() => post("editCluster")}
            />
            {connected && (
              <Button
                variant="secondary"
                icon="shield"
                onClick={() =>
                  vscode.postMessage({
                    command: "openView",
                    payload: { view: "acls", clusterId: overview.id },
                  })
                }
              >
                {t("overview.acls")}
              </Button>
            )}
            {connected && (
              <Button
                variant="secondary"
                icon="type-hierarchy"
                onClick={() =>
                  vscode.postMessage({
                    command: "openView",
                    payload: { view: "clusterMetadata", clusterId: overview.id },
                  })
                }
              >
                {t("overview.metadata")}
              </Button>
            )}
            {connected ? (
              <Button
                variant="secondary"
                icon="debug-disconnect"
                onClick={() => post("disconnectCluster")}
              >
                {t("overview.disconnect")}
              </Button>
            ) : (
              <Button icon="plug" onClick={() => post("connectCluster")}>
                {t("overview.connect")}
              </Button>
            )}
          </>
        }
      >
        <Properties
          items={[
            { label: t("common.protocol"), value: overview.securityProtocol },
            { label: t("overview.brokers"), value: overview.brokers.length },
            !!overview.mode && {
              label: t("overview.mode"),
              value: t(`metadata.mode.${overview.mode}`),
            },
            {
              label: t("overview.controller"),
              value:
                overview.controllerId != null ? `#${overview.controllerId}` : "—",
            },
            {
              label: t("overview.clusterId"),
              value: overview.clusterId ?? "—",
              mono: true,
            },
            !!overview.connectedSince && {
              label: t("overview.connectedSinceLabel"),
              value: new Date(overview.connectedSince).toLocaleString(),
            },
          ]}
        />
      </PageHeader>

      <div className="px-5 pb-8 flex flex-col gap-4 max-w-4xl">
        {overview.error && <Notice tone="error">{overview.error}</Notice>}

        <Section title={t("overview.brokers")} count={overview.brokers.length}>
          {overview.brokers.length === 0 ? (
            <EmptyState icon={connected ? "server" : "debug-disconnect"}>
              {connected ? t("overview.noBrokers") : t("overview.notConnected")}
            </EmptyState>
          ) : (
            <table className="sl-table">
              <thead>
                <tr>
                  <th className="w-24">{t("overview.nodeId")}</th>
                  <th>{t("overview.host")}</th>
                  <th className="w-24">{t("overview.port")}</th>
                  <th className="w-40">{t("overview.role")}</th>
                </tr>
              </thead>
              <tbody>
                {overview.brokers.map((b) => (
                  <tr key={b.nodeId}>
                    <td className="sl-mono">
                      <button
                        type="button"
                        className="sl-link"
                        title={t("overview.openBroker")}
                        onClick={() =>
                          vscode.postMessage({
                            command: "openView",
                            payload: {
                              view: "brokerDetail",
                              clusterId: overview.id,
                              brokerId: b.nodeId,
                            },
                          })
                        }
                      >
                        {b.nodeId}
                      </button>
                    </td>
                    <td className="sl-mono">{b.host}</td>
                    <td className="sl-mono">{b.port}</td>
                    <td>
                      {b.isController ? (
                        <span className="inline-flex items-center gap-1.5">
                          <Icon name="star-full" className="text-vscode-desc" />
                          {t("overview.roleController")}
                        </span>
                      ) : (
                        <span className="text-vscode-desc">
                          {t("overview.roleBroker")}
                        </span>
                      )}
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

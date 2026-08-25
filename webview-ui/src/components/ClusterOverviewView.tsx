import type { ClusterOverview } from "../../../shared/cluster";
import { vscode } from "../vscode";
import { Button, Card, StatusBadge } from "./ui";

export default function ClusterOverviewView({
  overview,
}: {
  overview?: ClusterOverview;
}) {
  if (!overview) {
    return (
      <div className="text-vscode-desc text-sm">Genel bakış yükleniyor…</div>
    );
  }

  const connected = overview.status === "connected";

  return (
    <div className="flex flex-col gap-5 max-w-3xl">
      <header className="flex items-center justify-between border-b border-vscode-border pb-4">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-semibold m-0">{overview.name}</h1>
          <StatusBadge status={overview.status} />
        </div>
        <div className="flex items-center gap-2">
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
              Bağlantıyı Kes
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
              Bağlan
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
            Düzenle
          </Button>
        </div>
      </header>

      {overview.error && (
        <div
          className="text-sm rounded px-3 py-2 border"
          style={{
            borderColor: "var(--vscode-errorForeground)",
            color: "var(--vscode-errorForeground)",
          }}
        >
          {overview.error}
        </div>
      )}

      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card title="Broker" value={overview.brokers.length} />
        <Card
          title="Controller"
          value={
            overview.controllerId != null ? `#${overview.controllerId}` : "—"
          }
        />
        <Card title="Protokol" value={overview.securityProtocol} />
        <Card
          title="Cluster ID"
          value={overview.clusterId ?? "—"}
        />
      </section>

      {overview.connectedSince && (
        <p className="text-vscode-desc text-xs m-0">
          Bağlantı zamanı:{" "}
          {new Date(overview.connectedSince).toLocaleString()}
        </p>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold m-0 text-vscode-desc uppercase tracking-wide">
          Brokerlar
        </h2>
        {overview.brokers.length === 0 ? (
          <p className="text-vscode-desc text-sm m-0">
            {connected ? "Broker bulunamadı." : "Bağlı değil."}
          </p>
        ) : (
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-left text-vscode-desc border-b border-vscode-border">
                <th className="py-2 font-medium">Node ID</th>
                <th className="py-2 font-medium">Host</th>
                <th className="py-2 font-medium">Port</th>
                <th className="py-2 font-medium">Rol</th>
              </tr>
            </thead>
            <tbody>
              {overview.brokers.map((b) => (
                <tr
                  key={b.nodeId}
                  className="border-b border-vscode-border/50 hover:bg-vscode-list-hover"
                >
                  <td className="py-2">{b.nodeId}</td>
                  <td className="py-2 font-mono">{b.host}</td>
                  <td className="py-2 font-mono">{b.port}</td>
                  <td className="py-2">
                    {b.isController ? "controller" : "broker"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

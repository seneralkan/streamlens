import { useMemo, useState } from "react";
import type {
  TopicActionResult,
  TopicConfigEntry,
  TopicDetail,
} from "../../../shared/topic";
import { vscode } from "../vscode";
import { Banner, Button, Card, TextInput } from "./ui";

const SOURCE_LABEL: Record<TopicConfigEntry["source"], string> = {
  topic: "topic",
  "dynamic-broker": "broker (dinamik)",
  "static-broker": "broker (statik)",
  default: "varsayılan",
  unknown: "bilinmiyor",
};

export default function TopicDetailView({
  clusterId,
  topic,
  detail,
  result,
}: {
  clusterId: string;
  topic: string;
  detail?: TopicDetail;
  result?: TopicActionResult;
}) {
  // Local edits to config values, keyed by config name.
  const [edits, setEdits] = useState<Record<string, string>>({});

  const original = useMemo(() => {
    const map: Record<string, string> = {};
    detail?.configs.forEach((c) => {
      map[c.name] = c.value ?? "";
    });
    return map;
  }, [detail]);

  const changes = useMemo(
    () =>
      Object.entries(edits)
        .filter(([name, value]) => value !== (original[name] ?? ""))
        .map(([name, value]) => ({ name, value })),
    [edits, original]
  );

  if (!detail || detail.name !== topic) {
    return (
      <div className="text-vscode-desc text-sm">Topic detayı yükleniyor…</div>
    );
  }

  const refresh = () =>
    vscode.postMessage({
      command: "requestTopicDetail",
      payload: { clusterId, topic },
    });

  const saveConfig = () => {
    if (changes.length === 0) {
      return;
    }
    vscode.postMessage({
      command: "updateTopicConfig",
      payload: { clusterId, topic, changes },
    });
    setEdits({});
  };

  const remove = () =>
    vscode.postMessage({
      command: "deleteTopic",
      payload: { clusterId, topic },
    });

  return (
    <div className="flex flex-col gap-5 max-w-4xl">
      <header className="flex items-center justify-between border-b border-vscode-border pb-4">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-xl font-semibold m-0 font-mono truncate">
            {detail.name}
          </h1>
          {detail.isInternal && (
            <span className="text-[11px] uppercase tracking-wide px-2 py-0.5 rounded-full border border-vscode-border text-vscode-desc">
              internal
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="secondary" onClick={refresh}>
            Yenile
          </Button>
          {!detail.isInternal && (
            <Button variant="secondary" onClick={remove}>
              Sil
            </Button>
          )}
        </div>
      </header>

      {result && <Banner ok={result.ok}>{result.message}</Banner>}

      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card title="Partition" value={detail.partitions.length} />
        <Card
          title="Replication Factor"
          value={detail.partitions[0]?.replicas.length ?? 0}
        />
        <Card title="Toplam Mesaj" value={detail.totalMessages.toLocaleString()} />
        <Card title="Config" value={detail.configs.length} />
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold m-0 text-vscode-desc uppercase tracking-wide">
          Partition Detayları
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-left text-vscode-desc border-b border-vscode-border">
                <th className="py-2 pr-4 font-medium">Partition</th>
                <th className="py-2 pr-4 font-medium">Leader</th>
                <th className="py-2 pr-4 font-medium">Replicas</th>
                <th className="py-2 pr-4 font-medium">ISR</th>
                <th className="py-2 pr-4 font-medium">Offline</th>
                <th className="py-2 pr-4 font-medium">Low</th>
                <th className="py-2 pr-4 font-medium">High</th>
                <th className="py-2 font-medium">Mesaj</th>
              </tr>
            </thead>
            <tbody>
              {detail.partitions.map((p) => {
                const underReplicated = p.isr.length < p.replicas.length;
                return (
                  <tr
                    key={p.partition}
                    className="border-b border-vscode-border/50 hover:bg-vscode-list-hover"
                  >
                    <td className="py-2 pr-4 font-mono">{p.partition}</td>
                    <td className="py-2 pr-4 font-mono">{p.leader}</td>
                    <td className="py-2 pr-4 font-mono">
                      {p.replicas.join(", ")}
                    </td>
                    <td
                      className="py-2 pr-4 font-mono"
                      style={
                        underReplicated
                          ? { color: "var(--vscode-errorForeground)" }
                          : undefined
                      }
                    >
                      {p.isr.join(", ")}
                    </td>
                    <td className="py-2 pr-4 font-mono">
                      {p.offlineReplicas.length
                        ? p.offlineReplicas.join(", ")
                        : "—"}
                    </td>
                    <td className="py-2 pr-4 font-mono">{p.low}</td>
                    <td className="py-2 pr-4 font-mono">{p.high}</td>
                    <td className="py-2 font-mono">
                      {p.messageCount.toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold m-0 text-vscode-desc uppercase tracking-wide">
            Konfigürasyon
          </h2>
          <div className="flex items-center gap-2">
            {changes.length > 0 && (
              <span className="text-xs text-vscode-desc">
                {changes.length} değişiklik
              </span>
            )}
            <Button onClick={saveConfig} disabled={changes.length === 0}>
              Kaydet
            </Button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-left text-vscode-desc border-b border-vscode-border">
                <th className="py-2 pr-4 font-medium w-1/3">Anahtar</th>
                <th className="py-2 pr-4 font-medium">Değer</th>
                <th className="py-2 font-medium">Kaynak</th>
              </tr>
            </thead>
            <tbody>
              {detail.configs.map((c) => {
                const value = edits[c.name] ?? c.value ?? "";
                const changed = value !== (original[c.name] ?? "");
                return (
                  <tr
                    key={c.name}
                    className="border-b border-vscode-border/50 align-top"
                  >
                    <td className="py-2 pr-4 font-mono break-all">
                      {c.name}
                      {c.isReadOnly && (
                        <span className="ml-1 text-[10px] text-vscode-desc">
                          (salt-okunur)
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-4">
                      {c.isReadOnly ? (
                        <span className="font-mono break-all text-vscode-desc">
                          {c.isSensitive ? "••••••" : c.value || "—"}
                        </span>
                      ) : (
                        <TextInput
                          value={value}
                          className={`w-full font-mono ${
                            changed ? "border-vscode-accent" : ""
                          }`}
                          onChange={(e) =>
                            setEdits((prev) => ({
                              ...prev,
                              [c.name]: e.target.value,
                            }))
                          }
                        />
                      )}
                    </td>
                    <td className="py-2 text-xs text-vscode-desc whitespace-nowrap">
                      {SOURCE_LABEL[c.source]}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {changes.length > 0 && (
          <p className="text-[11px] text-vscode-desc m-0">
            Kaydet'e basıldığında yalnızca değişen{" "}
            {changes.map((c) => c.name).join(", ")} anahtarları uygulanır.
          </p>
        )}
      </section>
    </div>
  );
}

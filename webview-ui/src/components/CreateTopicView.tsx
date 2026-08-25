import { useState } from "react";
import type { TopicActionResult } from "../../../shared/topic";
import { vscode } from "../vscode";
import { Banner, Button, Field, TextInput } from "./ui";

interface ConfigRow {
  name: string;
  value: string;
}

export default function CreateTopicView({
  clusterId,
  result,
}: {
  clusterId: string;
  result?: TopicActionResult;
}) {
  const [name, setName] = useState("");
  const [numPartitions, setNumPartitions] = useState(1);
  const [replicationFactor, setReplicationFactor] = useState(1);
  const [configs, setConfigs] = useState<ConfigRow[]>([]);
  const [error, setError] = useState<string | undefined>();

  const addConfig = () =>
    setConfigs((prev) => [...prev, { name: "", value: "" }]);

  const updateConfig = (index: number, patch: Partial<ConfigRow>) =>
    setConfigs((prev) =>
      prev.map((row, i) => (i === index ? { ...row, ...patch } : row))
    );

  const removeConfig = (index: number) =>
    setConfigs((prev) => prev.filter((_, i) => i !== index));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(undefined);

    if (!name.trim()) {
      setError("Topic adı gerekli.");
      return;
    }
    if (numPartitions < 1) {
      setError("Partition sayısı en az 1 olmalı.");
      return;
    }
    if (replicationFactor < 1) {
      setError("Replication factor en az 1 olmalı.");
      return;
    }
    const cleanConfigs = configs
      .map((c) => ({ name: c.name.trim(), value: c.value.trim() }))
      .filter((c) => c.name);

    vscode.postMessage({
      command: "createTopic",
      payload: {
        clusterId,
        name: name.trim(),
        numPartitions,
        replicationFactor,
        configs: cleanConfigs,
      },
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5 max-w-2xl">
      <header className="border-b border-vscode-border pb-4">
        <h1 className="text-xl font-semibold m-0">Topic Oluştur</h1>
        <p className="text-vscode-desc text-sm m-0 mt-1">
          Yeni bir topic tanımlayın. Config anahtarları isteğe bağlıdır.
        </p>
      </header>

      {(error || result) && (
        <Banner ok={!error && !!result?.ok}>
          {error ?? result?.message}
        </Banner>
      )}

      <Field label="Topic Adı">
        <TextInput
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="örn. orders.v1"
          className="font-mono"
        />
      </Field>

      <div className="grid grid-cols-2 gap-4">
        <Field label="Partition Sayısı">
          <TextInput
            type="number"
            min={1}
            value={numPartitions}
            onChange={(e) => setNumPartitions(Number(e.target.value))}
          />
        </Field>
        <Field
          label="Replication Factor"
          hint="Broker sayısını aşamaz."
        >
          <TextInput
            type="number"
            min={1}
            value={replicationFactor}
            onChange={(e) => setReplicationFactor(Number(e.target.value))}
          />
        </Field>
      </div>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-vscode-fg">
            Konfigürasyon (isteğe bağlı)
          </span>
          <Button variant="secondary" onClick={addConfig}>
            + Ekle
          </Button>
        </div>
        {configs.length === 0 ? (
          <p className="text-vscode-desc text-xs m-0">
            Örn. retention.ms, cleanup.policy, min.insync.replicas
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {configs.map((row, index) => (
              <div key={index} className="flex items-center gap-2">
                <TextInput
                  value={row.name}
                  onChange={(e) => updateConfig(index, { name: e.target.value })}
                  placeholder="anahtar"
                  className="font-mono flex-1"
                />
                <TextInput
                  value={row.value}
                  onChange={(e) => updateConfig(index, { value: e.target.value })}
                  placeholder="değer"
                  className="font-mono flex-1"
                />
                <button
                  type="button"
                  onClick={() => removeConfig(index)}
                  className="text-vscode-desc hover:text-vscode-fg px-2"
                  aria-label="Kaldır"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="flex items-center gap-2">
        <Button type="submit">Oluştur</Button>
      </div>
    </form>
  );
}

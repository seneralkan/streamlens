import { useState } from "react";
import type { TopicActionResult } from "../../../shared/topic";
import { vscode } from "../vscode";
import { useT } from "../i18n";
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
  const t = useT();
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
      setError(t("createTopic.errorNameRequired"));
      return;
    }
    if (numPartitions < 1) {
      setError(t("createTopic.errorPartitionsMin"));
      return;
    }
    if (replicationFactor < 1) {
      setError(t("createTopic.errorReplicationMin"));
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
        <h1 className="text-xl font-semibold m-0">{t("createTopic.title")}</h1>
        <p className="text-vscode-desc text-sm m-0 mt-1">
          {t("createTopic.subtitle")}
        </p>
      </header>

      {(error || result) && (
        <Banner ok={!error && !!result?.ok}>
          {error ?? result?.message}
        </Banner>
      )}

      <Field label={t("createTopic.topicName")}>
        <TextInput
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("createTopic.topicNamePlaceholder")}
          className="font-mono"
        />
      </Field>

      <div className="grid grid-cols-2 gap-4">
        <Field label={t("createTopic.partitionCount")}>
          <TextInput
            type="number"
            min={1}
            value={numPartitions}
            onChange={(e) => setNumPartitions(Number(e.target.value))}
          />
        </Field>
        <Field
          label={t("createTopic.replicationFactor")}
          hint={t("createTopic.replicationHint")}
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
            {t("createTopic.configurationOptional")}
          </span>
          <Button variant="secondary" onClick={addConfig}>
            {t("common.addWithPlus")}
          </Button>
        </div>
        {configs.length === 0 ? (
          <p className="text-vscode-desc text-xs m-0">
            {t("createTopic.configExamples")}
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {configs.map((row, index) => (
              <div key={index} className="flex items-center gap-2">
                <TextInput
                  value={row.name}
                  onChange={(e) => updateConfig(index, { name: e.target.value })}
                  placeholder={t("common.key")}
                  className="font-mono flex-1"
                />
                <TextInput
                  value={row.value}
                  onChange={(e) => updateConfig(index, { value: e.target.value })}
                  placeholder={t("common.value")}
                  className="font-mono flex-1"
                />
                <button
                  type="button"
                  onClick={() => removeConfig(index)}
                  className="text-vscode-desc hover:text-vscode-fg px-2"
                  aria-label={t("common.remove")}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="flex items-center gap-2">
        <Button type="submit">{t("common.create")}</Button>
      </div>
    </form>
  );
}

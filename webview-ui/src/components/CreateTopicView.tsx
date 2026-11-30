import { useState } from "react";
import type { TopicActionResult } from "../../../shared/topic";
import { vscode } from "../vscode";
import { useT } from "../i18n";
import { Banner, Button, Field, Icon, IconButton, TextInput } from "./ui";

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
    <div className="h-full overflow-y-auto">
      <form
        onSubmit={submit}
        className="max-w-[640px] px-5 py-6 flex flex-col"
        noValidate
      >
        <header className="flex flex-col gap-1 pb-4">
          <span className="sl-eyebrow">
            <Icon name="symbol-event" />
            {t("topic.kind")}
          </span>
          <h1 className="sl-title">{t("createTopic.title")}</h1>
          <p className="m-0 text-vscode-desc">{t("createTopic.subtitle")}</p>
        </header>

        <section className="sl-form-group">
          <Field label={t("createTopic.topicName")}>
            <TextInput
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("createTopic.topicNamePlaceholder")}
              className={`sl-mono ${error && !name.trim() ? "sl-input--invalid" : ""}`}
              autoFocus
            />
          </Field>
          <div className="grid grid-cols-2 gap-4 max-w-[420px]">
            <Field label={t("createTopic.partitionCount")}>
              <TextInput
                type="number"
                min={1}
                value={numPartitions}
                onChange={(e) => setNumPartitions(Number(e.target.value))}
              />
            </Field>
            <Field label={t("createTopic.replicationFactor")}>
              <TextInput
                type="number"
                min={1}
                value={replicationFactor}
                onChange={(e) => setReplicationFactor(Number(e.target.value))}
              />
            </Field>
          </div>
          <span className="sl-field-hint -mt-2">
            {t("createTopic.replicationHint")}
          </span>
        </section>

        <section className="sl-form-group">
          <div className="flex flex-col gap-1">
            <h2 className="sl-h2">{t("createTopic.configurationOptional")}</h2>
            <span className="sl-field-hint">
              {t("createTopic.configExamples")}
            </span>
          </div>
          {configs.length > 0 && (
            <div className="flex flex-col gap-1.5">
              {configs.map((row, index) => (
                <div key={index} className="flex items-center gap-1.5">
                  <TextInput
                    value={row.name}
                    onChange={(e) =>
                      updateConfig(index, { name: e.target.value })
                    }
                    placeholder="retention.ms"
                    aria-label={t("common.key")}
                    className="sl-mono flex-1"
                  />
                  <TextInput
                    value={row.value}
                    onChange={(e) =>
                      updateConfig(index, { value: e.target.value })
                    }
                    placeholder={t("common.value")}
                    aria-label={t("common.value")}
                    className="sl-mono flex-1"
                  />
                  <IconButton
                    icon="close"
                    label={t("common.remove")}
                    onClick={() => removeConfig(index)}
                  />
                </div>
              ))}
            </div>
          )}
          <button type="button" className="sl-link self-start" onClick={addConfig}>
            <Icon name="add" />
            {t("createTopic.addConfig")}
          </button>
        </section>

        <div className="flex flex-col gap-3 pt-4 border-t border-vscode-border-subtle">
          {(error || result) && (
            <Banner ok={!error && !!result?.ok}>
              {error ?? result?.message}
            </Banner>
          )}
          <div>
            <Button type="submit">{t("common.create")}</Button>
          </div>
        </div>
      </form>
    </div>
  );
}

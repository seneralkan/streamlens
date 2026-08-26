import { useEffect, useState } from "react";
import type {
  ClusterFormData,
  ConnectionResult,
} from "../../../shared/cluster";
import type {
  SaslMechanism,
  SecurityProtocol,
} from "../../../shared/connection";
import { vscode } from "../vscode";
import { useT } from "../i18n";
import { Button, Field, Section, Select, TextArea, TextInput } from "./ui";

const EMPTY_FORM: ClusterFormData = {
  name: "",
  brokers: "",
  securityProtocol: "PLAINTEXT",
  sslRejectUnauthorized: true,
};

const PROTOCOLS: SecurityProtocol[] = [
  "PLAINTEXT",
  "SASL_PLAINTEXT",
  "SASL_SSL",
  "SSL",
];

const MECHANISMS: SaslMechanism[] = [
  "plain",
  "scram-sha-256",
  "scram-sha-512",
];

export default function ClusterForm({
  mode,
  initial,
  testResult,
  saveResult,
}: {
  mode: "add" | "edit";
  initial?: ClusterFormData;
  testResult?: ConnectionResult;
  saveResult?: ConnectionResult;
}) {
  const t = useT();
  const [form, setForm] = useState<ClusterFormData>(initial ?? EMPTY_FORM);

  useEffect(() => {
    setForm(initial ?? EMPTY_FORM);
  }, [initial]);

  const update = <K extends keyof ClusterFormData>(
    key: K,
    value: ClusterFormData[K]
  ) => setForm((prev) => ({ ...prev, [key]: value }));

  const usesSasl =
    form.securityProtocol === "SASL_PLAINTEXT" ||
    form.securityProtocol === "SASL_SSL";
  const usesSsl =
    form.securityProtocol === "SSL" || form.securityProtocol === "SASL_SSL";

  return (
    <div className="flex flex-col gap-4 max-w-2xl">
      <header className="pb-1">
        <h1 className="text-xl font-semibold m-0">
          {mode === "add" ? t("clusterForm.titleAdd") : t("clusterForm.titleEdit")}
        </h1>
        <p className="text-vscode-desc text-xs m-0 mt-1">
          {t("clusterForm.subtitle")}
        </p>
      </header>

      <Section title={t("clusterForm.sectionConnection")}>
        <div className="flex flex-col gap-4">
          <Field label={t("clusterForm.clusterName")}>
            <TextInput
              value={form.name}
              placeholder="local-dev"
              onChange={(e) => update("name", e.target.value)}
            />
          </Field>

          <Field
            label={t("clusterForm.brokerAddresses")}
            hint={t("clusterForm.commaSeparated")}
          >
            <TextInput
              value={form.brokers}
              placeholder="localhost:9092, localhost:9093"
              onChange={(e) => update("brokers", e.target.value)}
            />
          </Field>

          <Field label={t("clusterForm.securityProtocol")}>
            <Select
              value={form.securityProtocol}
              onChange={(e) =>
                update("securityProtocol", e.target.value as SecurityProtocol)
              }
            >
              {PROTOCOLS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Section>

      {usesSasl && (
        <Section title={t("clusterForm.sectionAuth")}>
          <div className="grid grid-cols-2 gap-4">
            <Field label={t("clusterForm.saslMechanism")}>
              <Select
                value={form.saslMechanism ?? ""}
                onChange={(e) =>
                  update(
                    "saslMechanism",
                    (e.target.value || undefined) as SaslMechanism | undefined
                  )
                }
              >
                <option value="">{t("common.selectEllipsis")}</option>
                {MECHANISMS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("clusterForm.username")}>
              <TextInput
                value={form.saslUsername ?? ""}
                onChange={(e) => update("saslUsername", e.target.value)}
              />
            </Field>
            <Field
              label={t("clusterForm.password")}
              hint={
                mode === "edit"
                  ? t("clusterForm.passwordEditHint")
                  : undefined
              }
            >
              <TextInput
                type="password"
                value={form.saslPassword ?? ""}
                onChange={(e) => update("saslPassword", e.target.value)}
              />
            </Field>
          </div>
        </Section>
      )}

      {usesSsl && (
        <Section title={t("clusterForm.sectionTls")} resizable>
          <div className="flex flex-col gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.sslRejectUnauthorized ?? true}
                onChange={(e) =>
                  update("sslRejectUnauthorized", e.target.checked)
                }
              />
              {t("clusterForm.certificateValidation")}
            </label>
            <Field
              label={t("clusterForm.caCertificate")}
              hint={t("common.optional")}
            >
              <TextArea
                rows={2}
                value={form.sslCa ?? ""}
                onChange={(e) => update("sslCa", e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field
                label={t("clusterForm.clientCertificate")}
                hint={t("common.optional")}
              >
                <TextArea
                  rows={2}
                  value={form.sslCert ?? ""}
                  onChange={(e) => update("sslCert", e.target.value)}
                />
              </Field>
              <Field
                label={t("clusterForm.clientKey")}
                hint={t("common.optional")}
              >
                <TextArea
                  rows={2}
                  value={form.sslKey ?? ""}
                  onChange={(e) => update("sslKey", e.target.value)}
                />
              </Field>
            </div>
          </div>
        </Section>
      )}

      <Section title={t("clusterForm.sectionSchema")} defaultOpen={false}>
        <Field
          label={t("clusterForm.schemaRegistryUrl")}
          hint={t("common.optional")}
        >
          <TextInput
            value={form.schemaRegistryUrl ?? ""}
            placeholder="http://localhost:8081"
            onChange={(e) => update("schemaRegistryUrl", e.target.value)}
          />
        </Field>
      </Section>

      {testResult && (
        <ResultBanner ok={testResult.ok} message={testResult.message} />
      )}
      {saveResult && !saveResult.ok && (
        <ResultBanner ok={false} message={saveResult.message} />
      )}

      <div className="flex items-center gap-2 justify-end border-t border-vscode-border-subtle pt-4">
        <Button
          variant="secondary"
          onClick={() =>
            vscode.postMessage({ command: "testConnection", payload: form })
          }
        >
          {t("clusterForm.testConnection")}
        </Button>
        <Button
          onClick={() =>
            vscode.postMessage({ command: "saveCluster", payload: form })
          }
        >
          {t("common.save")}
        </Button>
      </div>
    </div>
  );
}

function ResultBanner({ ok, message }: { ok: boolean; message: string }) {
  return (
    <div
      className="text-sm rounded px-3 py-2 border"
      style={{
        borderColor: ok
          ? "var(--vscode-charts-green)"
          : "var(--vscode-errorForeground)",
        color: ok
          ? "var(--vscode-charts-green)"
          : "var(--vscode-errorForeground)",
      }}
    >
      {message}
    </div>
  );
}

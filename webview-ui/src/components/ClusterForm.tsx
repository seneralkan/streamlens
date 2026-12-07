import { useEffect, useState } from "react";
import type {
  ClusterFormData,
  ConnectionResult,
} from "../../../shared/cluster";
import type {
  AgentAccess,
  ClusterEnvironment,
  SaslMechanism,
  SecurityProtocol,
} from "../../../shared/connection";
import { vscode } from "../vscode";
import { useT } from "../i18n";
import {
  Banner,
  Button,
  Checkbox,
  Field,
  Icon,
  Select,
  TextArea,
  TextInput,
} from "./ui";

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

const ENVIRONMENTS: ClusterEnvironment[] = ["local", "dev", "stage", "prod"];

const AGENT_ACCESS: AgentAccess[] = ["off", "read", "sandbox"];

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
    <div className="h-full overflow-y-auto">
      <div className="max-w-[640px] px-5 py-6 flex flex-col">
        <header className="flex flex-col gap-1 pb-4">
          <span className="sl-eyebrow">
            <Icon name="plug" />
            {t("overview.kind")}
          </span>
          <h1 className="sl-title">
            {mode === "add"
              ? t("clusterForm.titleAdd")
              : t("clusterForm.titleEdit")}
          </h1>
          <p className="m-0 text-vscode-desc">{t("clusterForm.subtitle")}</p>
        </header>

        <FormGroup title={t("clusterForm.sectionConnection")}>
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
              className="sl-mono"
            />
          </Field>
          <Field label={t("clusterForm.securityProtocol")}>
            <Select
              value={form.securityProtocol}
              onChange={(e) =>
                update("securityProtocol", e.target.value as SecurityProtocol)
              }
              className="max-w-[240px]"
            >
              {PROTOCOLS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>
          </Field>
        </FormGroup>

        {usesSasl && (
          <FormGroup title={t("clusterForm.sectionAuth")}>
            <Field label={t("clusterForm.saslMechanism")}>
              <Select
                value={form.saslMechanism ?? ""}
                onChange={(e) =>
                  update(
                    "saslMechanism",
                    (e.target.value || undefined) as SaslMechanism | undefined
                  )
                }
                className="max-w-[240px]"
              >
                <option value="">{t("common.selectEllipsis")}</option>
                {MECHANISMS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-4 items-end">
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
          </FormGroup>
        )}

        {usesSsl && (
          <FormGroup title={t("clusterForm.sectionTls")}>
            <Checkbox
              checked={form.sslRejectUnauthorized ?? true}
              onChange={(v) => update("sslRejectUnauthorized", v)}
              label={t("clusterForm.certificateValidation")}
            />
            <Field
              label={t("clusterForm.caCertificate")}
              hint={t("common.optional")}
            >
              <TextArea
                rows={3}
                value={form.sslCa ?? ""}
                placeholder="-----BEGIN CERTIFICATE-----"
                onChange={(e) => update("sslCa", e.target.value)}
              />
            </Field>
            <Field
              label={t("clusterForm.clientCertificate")}
              hint={t("common.optional")}
            >
              <TextArea
                rows={3}
                value={form.sslCert ?? ""}
                onChange={(e) => update("sslCert", e.target.value)}
              />
            </Field>
            <Field
              label={t("clusterForm.clientKey")}
              hint={t("common.optional")}
            >
              <TextArea
                rows={3}
                value={form.sslKey ?? ""}
                onChange={(e) => update("sslKey", e.target.value)}
              />
            </Field>
          </FormGroup>
        )}

        <FormGroup title={t("clusterForm.sectionSchema")}>
          <Field
            label={t("clusterForm.schemaRegistryUrl")}
            hint={t("clusterForm.schemaRegistryHint")}
          >
            <TextInput
              value={form.schemaRegistryUrl ?? ""}
              placeholder="http://localhost:8081"
              onChange={(e) => update("schemaRegistryUrl", e.target.value)}
              className="sl-mono"
            />
          </Field>
        </FormGroup>

        <FormGroup title={t("clusterForm.sectionAgent")}>
          <Field label={t("clusterForm.environment")}>
            <Select
              value={form.environment ?? ""}
              onChange={(e) =>
                update(
                  "environment",
                  (e.target.value || undefined) as
                    | ClusterEnvironment
                    | undefined
                )
              }
              className="max-w-[240px]"
            >
              <option value="">{t("clusterForm.environmentNotSet")}</option>
              {ENVIRONMENTS.map((env) => (
                <option key={env} value={env}>
                  {env}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={t("clusterForm.agentAccess")}
            hint={t("clusterForm.agentAccessHint")}
          >
            <Select
              value={form.agentAccess ?? ""}
              onChange={(e) =>
                update(
                  "agentAccess",
                  (e.target.value || undefined) as AgentAccess | undefined
                )
              }
              className="max-w-[240px]"
            >
              <option value="">{t("clusterForm.agentAccessDefault")}</option>
              {AGENT_ACCESS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </Select>
          </Field>
        </FormGroup>

        <div className="flex flex-col gap-3 pt-4 border-t border-vscode-border-subtle">
          {testResult && (
            <Banner ok={testResult.ok}>{testResult.message}</Banner>
          )}
          {saveResult && !saveResult.ok && (
            <Banner ok={false}>{saveResult.message}</Banner>
          )}
          <div className="flex items-center gap-2">
            <Button
              onClick={() =>
                vscode.postMessage({ command: "saveCluster", payload: form })
              }
            >
              {t("common.save")}
            </Button>
            <Button
              variant="secondary"
              icon="plug"
              onClick={() =>
                vscode.postMessage({ command: "testConnection", payload: form })
              }
            >
              {t("clusterForm.testConnection")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function FormGroup({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="sl-form-group">
      <h2 className="sl-h2">{title}</h2>
      {children}
    </section>
  );
}

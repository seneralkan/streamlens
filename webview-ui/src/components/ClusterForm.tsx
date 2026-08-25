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
import { Button, Field, Select, TextArea, TextInput } from "./ui";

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
    <div className="flex flex-col gap-5 max-w-2xl">
      <header className="border-b border-vscode-border pb-4">
        <h1 className="text-xl font-semibold m-0">
          {mode === "add" ? "Yeni Cluster" : "Cluster Düzenle"}
        </h1>
        <p className="text-vscode-desc text-xs m-0 mt-1">
          Bağlantı bilgilerini girin. Kimlik bilgileri güvenli şekilde
          saklanır.
        </p>
      </header>

      <Field label="Cluster adı">
        <TextInput
          value={form.name}
          placeholder="local-dev"
          onChange={(e) => update("name", e.target.value)}
        />
      </Field>

      <Field label="Broker adresleri" hint="Virgülle ayırın">
        <TextInput
          value={form.brokers}
          placeholder="localhost:9092, localhost:9093"
          onChange={(e) => update("brokers", e.target.value)}
        />
      </Field>

      <Field label="Güvenlik protokolü">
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

      {usesSasl && (
        <div className="grid grid-cols-2 gap-4">
          <Field label="SASL mekanizması">
            <Select
              value={form.saslMechanism ?? ""}
              onChange={(e) =>
                update(
                  "saslMechanism",
                  (e.target.value || undefined) as SaslMechanism | undefined
                )
              }
            >
              <option value="">Seçin…</option>
              {MECHANISMS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Kullanıcı adı">
            <TextInput
              value={form.saslUsername ?? ""}
              onChange={(e) => update("saslUsername", e.target.value)}
            />
          </Field>
          <Field
            label="Parola"
            hint={
              mode === "edit"
                ? "Değiştirmek istemiyorsanız boş bırakın"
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
      )}

      {usesSsl && (
        <div className="flex flex-col gap-4 border border-vscode-border rounded-lg p-4">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.sslRejectUnauthorized ?? true}
              onChange={(e) =>
                update("sslRejectUnauthorized", e.target.checked)
              }
            />
            Sertifika doğrulaması (self-signed için kapatın)
          </label>
          <Field label="CA sertifikası (PEM)" hint="Opsiyonel">
            <TextArea
              rows={2}
              value={form.sslCa ?? ""}
              onChange={(e) => update("sslCa", e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="İstemci sertifikası (mTLS)" hint="Opsiyonel">
              <TextArea
                rows={2}
                value={form.sslCert ?? ""}
                onChange={(e) => update("sslCert", e.target.value)}
              />
            </Field>
            <Field label="İstemci anahtarı (mTLS)" hint="Opsiyonel">
              <TextArea
                rows={2}
                value={form.sslKey ?? ""}
                onChange={(e) => update("sslKey", e.target.value)}
              />
            </Field>
          </div>
        </div>
      )}

      <Field label="Schema Registry URL" hint="Opsiyonel">
        <TextInput
          value={form.schemaRegistryUrl ?? ""}
          placeholder="http://localhost:8081"
          onChange={(e) => update("schemaRegistryUrl", e.target.value)}
        />
      </Field>

      {testResult && (
        <ResultBanner ok={testResult.ok} message={testResult.message} />
      )}
      {saveResult && !saveResult.ok && (
        <ResultBanner ok={false} message={saveResult.message} />
      )}

      <div className="flex items-center gap-2 justify-end border-t border-vscode-border pt-4">
        <Button
          variant="secondary"
          onClick={() =>
            vscode.postMessage({ command: "testConnection", payload: form })
          }
        >
          Bağlantıyı Test Et
        </Button>
        <Button
          onClick={() =>
            vscode.postMessage({ command: "saveCluster", payload: form })
          }
        >
          Kaydet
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

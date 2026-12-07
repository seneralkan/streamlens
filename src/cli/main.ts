/**
 * `streamlens` CLI (`dist/cli.js`). Headless, no VS Code needed:
 *
 *   streamlens verify --spec .streamlens/verify.json [--json]
 *
 * Exit codes: 0 pass, 2 verification failed (Claude Code Stop hooks send the
 * agent back to work on 2), 1 bad spec or cluster unreachable.
 */
import { readFileSync } from "fs";
import type { ClusterConnection } from "../../shared/connection";
import { createKafkaClient } from "../kafka/kafkaClientFactory";
import { SchemaRegistryClient } from "../kafka/schemaRegistryClient";
import { verifyFlow, type VerifyResult, type VerifySpec } from "../agent/verify";

declare const __VERSION__: string;

const USAGE = `streamlens ${typeof __VERSION__ === "string" ? __VERSION__ : "dev"}

Usage: streamlens verify --spec <file.json> [--json]

Spec: { "cluster": { "brokers": ["localhost:9092"], ... }, "input": {...}, "expect": [...],
        "expectEmpty": [...], "group": "...", "timeoutMs": 10000 }
Secrets come from env: STREAMLENS_SASL_PASSWORD, STREAMLENS_SCHEMA_REGISTRY_AUTH (user:pass).
Exit: 0 pass, 2 fail, 1 error.`;

type SpecFile = VerifySpec & {
  cluster: Omit<ClusterConnection, "id" | "name" | "securityProtocol"> &
    Partial<Pick<ClusterConnection, "securityProtocol">>;
  redactKeys?: string[];
};

export function formatResult(r: VerifyResult): string {
  const lines = r.steps.map((s) => {
    const seen = s.seen?.length ? `\n      seen: ${JSON.stringify(s.seen)}` : "";
    return `  ${s.pass ? "✓" : "✗"} ${s.name}: ${s.detail}${seen}`;
  });
  return [
    `streamlens verify: ${r.pass ? "PASS" : "FAIL"} (${r.durationMs} ms, correlation ${r.correlationId})`,
    ...lines,
  ].join("\n");
}

async function main(argv: string[]): Promise<number> {
  if (argv.includes("--version")) {
    process.stdout.write(USAGE.split("\n")[0] + "\n");
    return 0;
  }
  const specPath = argv[argv.indexOf("--spec") + 1];
  if (argv[0] !== "verify" || !argv.includes("--spec") || !specPath) {
    process.stderr.write(USAGE + "\n");
    return 1;
  }
  const spec = JSON.parse(readFileSync(specPath, "utf8")) as SpecFile;
  if (!spec.cluster?.brokers?.length || !spec.input?.topic) {
    throw new Error("Spec needs cluster.brokers and input.topic.");
  }
  const connection: ClusterConnection = {
    id: "cli",
    name: "cli",
    securityProtocol: "PLAINTEXT",
    ...spec.cluster,
  };
  const kafka = createKafkaClient(connection, { saslPassword: process.env.STREAMLENS_SASL_PASSWORD });
  const registry = connection.schemaRegistryUrl
    ? new SchemaRegistryClient(connection.schemaRegistryUrl, process.env.STREAMLENS_SCHEMA_REGISTRY_AUTH)
    : undefined;
  const admin = kafka.admin();
  await admin.connect();
  try {
    const result = await verifyFlow(kafka, admin, spec, {
      redactKeys: spec.redactKeys ?? ["password", "secret", "token", "apiKey", "authorization"],
      resolver: registry
        ? async (id) => {
            const s = await registry.getById(id);
            return s ? { schema: s.schema, schemaType: s.schemaType } : undefined;
          }
        : undefined,
    });
    const out = argv.includes("--json") ? JSON.stringify(result, null, 2) : formatResult(result);
    // Stop hooks show stderr to the agent on exit 2.
    (result.pass ? process.stdout : process.stderr).write(out + "\n");
    return result.pass ? 0 : 2;
  } finally {
    await admin.disconnect();
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err) => {
      process.stderr.write(`streamlens: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exit(1);
    }
  );
}

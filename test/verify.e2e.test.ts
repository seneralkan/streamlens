import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFile } from "child_process";
import { mkdtempSync, writeFileSync } from "fs";
import * as os from "os";
import * as path from "path";
import { build } from "esbuild";
import type { Admin, Consumer, Kafka, Producer } from "kafkajs";
import { verifyFlow } from "../src/agent/verify";
import { createTopic, deleteTopic } from "../src/kafka/topicService";
import { BROKER, testKafka, uniqueName } from "./helpers/kafka";

/**
 * A tiny "service under test" doubles each order total from IN to OUT, and
 * sends records without a total to DLQ. verify_flow and the CLI must pass on
 * a good fixture and fail (exit 2) on a bad one.
 */
describe("verify flow (e2e)", () => {
  const IN = uniqueName("agent.orders-in");
  const OUT = uniqueName("agent.orders-out");
  const DLQ = uniqueName("agent.orders-dlq");
  const GROUP = uniqueName("orders-worker");
  let kafka: Kafka;
  let admin: Admin;
  let service: Consumer;
  let out: Producer;
  let cli: string;
  const dir = mkdtempSync(path.join(os.tmpdir(), "streamlens-verify-"));

  beforeAll(async () => {
    kafka = testKafka("e2e-verify");
    admin = kafka.admin();
    await admin.connect();
    for (const name of [IN, OUT, DLQ]) {
      await createTopic(admin, { clusterId: "v", name, numPartitions: 1, replicationFactor: 1, configs: [] });
    }
    out = kafka.producer();
    await out.connect();
    service = kafka.consumer({ groupId: GROUP, sessionTimeout: 10000 });
    await service.connect();
    await service.subscribe({ topic: IN, fromBeginning: false });
    // Wait for the service to own the partition before producing fixtures.
    const joined = new Promise<void>((resolve) => service.on(service.events.GROUP_JOIN, () => resolve()));
    await service.run({
      eachMessage: async ({ message }) => {
        const order = JSON.parse(message.value!.toString());
        const [topic, value] =
          typeof order.total === "number" ? [OUT, { ...order, total: order.total * 2 }] : [DLQ, order];
        await out.send({ topic, messages: [{ key: message.key, value: JSON.stringify(value) }] });
      },
    });
    await joined;

    const outfile = path.join(dir, "cli.js");
    await build({
      entryPoints: ["src/cli/main.ts"],
      bundle: true,
      platform: "node",
      outfile,
      alias: { vscode: "./src/cli/vscode-stub.ts" },
      define: { __VERSION__: '"test"' },
      logLevel: "silent",
    });
    cli = outfile;
  }, 60000);

  afterAll(async () => {
    await service?.disconnect();
    await out?.disconnect();
    for (const name of [IN, OUT, DLQ]) await deleteTopic(admin, name).catch(() => undefined);
    await admin?.disconnect();
  });

  const spec = (total: unknown, expected: number) => ({
    input: { topic: IN, key: "k", value: { id: "{{correlationId}}", total } },
    expect: [{ topic: OUT, match: { id: "{{correlationId}}", total: expected } }],
    expectEmpty: [DLQ],
    group: GROUP,
    timeoutMs: 8000,
  });

  it("passes when the service produces the expected output", async () => {
    const r = await verifyFlow(kafka, admin, spec(21, 42), { redactKeys: [] });
    expect(r.steps.map((s) => [s.name.split(" ")[0], s.pass])).toEqual([
      ["produce", true],
      ["expect", true],
      ["group", true],
      ["empty", true],
    ]);
    expect(r.pass).toBe(true);
  });

  it("fails with what arrived instead", async () => {
    const r = await verifyFlow(kafka, admin, spec(21, 43), { redactKeys: [], });
    expect(r.pass).toBe(false);
    const step = r.steps.find((s) => s.name.startsWith("expect"))!;
    expect(step.pass).toBe(false);
    expect(JSON.stringify(step.seen)).toContain("42");
  });

  it("flags DLQ growth", async () => {
    const r = await verifyFlow(kafka, admin, { ...spec(undefined, 0), expect: [], timeoutMs: 6000 }, { redactKeys: [] });
    expect(r.steps.find((s) => s.name.startsWith("empty"))).toMatchObject({ pass: false });
  });

  it("CLI exits 0 on pass and 2 on failure", async () => {
    // Async: the service under test runs in this process and must keep consuming.
    const run = (total: number, expected: number) => {
      const file = path.join(dir, `spec-${expected}.json`);
      writeFileSync(file, JSON.stringify({ cluster: { brokers: [BROKER] }, ...spec(total, expected) }));
      return new Promise<{ code: number; stdout: string; stderr: string }>((resolve) =>
        execFile(process.execPath, [cli, "verify", "--spec", file], { timeout: 30000 }, (err, stdout, stderr) =>
          resolve({ code: err ? Number(err.code) : 0, stdout, stderr })
        )
      );
    };
    const pass = await run(5, 10);
    expect(pass.code).toBe(0);
    expect(pass.stdout).toContain("PASS");
    const fail = await run(5, 11);
    expect(fail.code).toBe(2);
    expect(fail.stderr).toContain("FAIL");
    expect(fail.stderr).toContain("✗ expect");
  }, 60000);
});

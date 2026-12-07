import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawn, type ChildProcessWithoutNullStreams } from "child_process";
import { createInterface } from "readline";
import * as os from "os";
import * as path from "path";
import { build } from "esbuild";
import type { Admin, Kafka } from "kafkajs";
import { startAgentBridge, type AgentBridge } from "../src/agent/mcpServer";
import type { AgentDeps } from "../src/agent/tools";
import { SchemaRegistryController } from "../src/schemaRegistryController";
import { createTopic, deleteTopic } from "../src/kafka/topicService";
import { BROKER, SR_URL, produce, testKafka, uniqueName } from "./helpers/kafka";
import type { ClusterConnection } from "../shared/connection";

/**
 * Drives the real stdio shim → socket → handler → Kafka path the way an MCP
 * client would: newline-delimited JSON-RPC on the shim's stdin/stdout.
 */
describe("agent MCP bridge (e2e)", () => {
  const topic = uniqueName("e2e-agent");
  const cluster: ClusterConnection = {
    id: "c1",
    name: "local",
    brokers: [BROKER],
    securityProtocol: "PLAINTEXT",
    schemaRegistryUrl: SR_URL,
  };
  let kafka: Kafka;
  let admin: Admin;
  let bridge: AgentBridge;
  let shim: ChildProcessWithoutNullStreams;
  const audit: string[] = [];
  const pending = new Map<number, (msg: any) => void>();
  let nextId = 1;

  const call = (method: string, params?: object): Promise<any> =>
    new Promise((resolve) => {
      const id = nextId++;
      pending.set(id, resolve);
      shim.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  const tool = async (name: string, args: object) => {
    const res = await call("tools/call", { name, arguments: args });
    const text = res.result.content[0].text;
    return { isError: !!res.result.isError, text, json: () => JSON.parse(text) };
  };

  beforeAll(async () => {
    kafka = testKafka("e2e-agent");
    admin = kafka.admin();
    await admin.connect();
    await createTopic(admin, { clusterId: "c1", name: topic, numPartitions: 2, replicationFactor: 1, configs: [] });
    await produce(topic, [
      { key: "a", value: JSON.stringify({ user: "ada", password: "hunter2" }) },
      { key: "b", value: JSON.stringify({ user: "bob", nested: { apiKey: "k" } }) },
      { key: "c", value: "plain text" },
    ]);

    const deps: AgentDeps = {
      clusters: () => [cluster],
      manager: {
        getAdmin: () => admin,
        getKafka: () => kafka,
        getStatus: () => "connected",
        getOverview: () => undefined,
      },
      schemas: new SchemaRegistryController({
        get: () => cluster,
        getSecrets: async () => undefined,
      } as never),
      redactKeys: () => ["password", "apiKey"],
      sandboxPrefixes: () => ["agent."],
    };
    bridge = await startAgentBridge(deps, (l) => audit.push(l), "test");

    const outdir = path.join(os.tmpdir(), uniqueName("streamlens-shim"));
    await build({ entryPoints: ["src/agent/mcpShim.ts"], bundle: true, platform: "node", outdir, logLevel: "silent" });
    shim = spawn(process.execPath, [path.join(outdir, "mcpShim.js")], {
      env: { ...process.env, STREAMLENS_MCP_SOCKET: bridge.socketPath, STREAMLENS_MCP_TOKEN: bridge.token },
    });
    createInterface({ input: shim.stdout }).on("line", (line) => {
      const msg = JSON.parse(line);
      pending.get(msg.id)?.(msg);
      pending.delete(msg.id);
    });
  });

  afterAll(async () => {
    shim?.kill();
    bridge?.close();
    await deleteTopic(admin, topic).catch(() => undefined);
    await admin?.disconnect();
  });

  it("initializes and lists read-only tools", async () => {
    const init = await call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } });
    expect(init.result.serverInfo).toEqual({ name: "streamlens", version: "test" });
    const list = await call("tools/list");
    const names = list.result.tools.map((t: { name: string }) => t.name);
    expect(names).toContain("sample_messages");
    expect(names.some((n: string) => /delete|reset|register/.test(n))).toBe(false);
    const writable = list.result.tools.filter((t: { annotations: { readOnlyHint: boolean } }) => !t.annotations.readOnlyHint);
    expect(writable.map((t: { name: string }) => t.name).sort()).toEqual(["create_sandbox_topic", "produce_test_message", "verify_flow"]);
  });

  it("describes the topic", async () => {
    const res = await tool("describe_topic", { clusterId: "c1", topic });
    expect(res.isError).toBe(false);
    expect(res.json().partitions).toHaveLength(2);
  });

  it("samples messages with redaction and returns before the timeout", async () => {
    const started = Date.now();
    const res = await tool("sample_messages", { clusterId: "c1", topic, limit: 10 });
    expect(res.isError).toBe(false);
    const messages = res.json().messages;
    expect(messages).toHaveLength(3);
    const values = messages.map((m: { value: unknown }) => m.value);
    expect(values).toContainEqual({ user: "ada", password: "[redacted]" });
    expect(values).toContainEqual({ user: "bob", nested: { apiKey: "[redacted]" } });
    expect(values).toContain("plain text");
    expect(res.text).not.toContain("hunter2");
    expect(Date.now() - started).toBeLessThan(10000);
  });

  it("keeps an unlabelled cluster read-only", async () => {
    const res = await tool("produce_test_message", { clusterId: "c1", topic: "agent.x", value: "v" });
    expect(res.isError).toBe(true);
    expect(res.text).toContain("is read; this tool needs sandbox");
  });

  it("refuses unknown and disconnected clusters with a tool error", async () => {
    const res = await tool("list_topics", { clusterId: "nope" });
    expect(res.isError).toBe(true);
    expect(res.text).toContain("Unknown cluster");
    expect(audit.some((l) => l.startsWith("list_topics") && l.includes("error"))).toBe(true);
  });
});

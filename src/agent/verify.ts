import { randomUUID } from "crypto";
import type { Admin, Kafka } from "kafkajs";
import type { ConsumedMessage } from "../../shared/message";
import { MessageConsumerSession } from "../kafka/messageConsumer";
import { getConsumerGroupDetail } from "../kafka/consumerGroupService";
import type { SchemaResolver } from "../serialization";
import { field } from "./redact";

/**
 * One end-to-end check: produce a fixture, then assert what the system under
 * test did with it. `{{correlationId}}` anywhere in input or expectations is
 * replaced with a fresh id, so the expected output can be told apart from
 * everything else on the topic.
 */
export interface VerifySpec {
  input: { topic: string; key?: string; value: unknown; headers?: Record<string, string> };
  /** A record matching each entry must appear on its topic after the fixture. */
  expect?: { topic: string; key?: string; match?: unknown }[];
  /** These topics (e.g. DLQs) must get no new records. */
  expectEmpty?: string[];
  /** This consumer group must commit past the fixture. */
  group?: string;
  /** Default 10000, max 60000. */
  timeoutMs?: number;
}

export interface VerifyStep {
  name: string;
  pass: boolean;
  detail: string;
  /** Up to 3 records seen instead, when an expectation failed. */
  seen?: unknown[];
}

export interface VerifyResult {
  pass: boolean;
  correlationId: string;
  durationMs: number;
  steps: VerifyStep[];
}

export interface VerifyOptions {
  redactKeys: string[];
  resolver?: SchemaResolver;
}

export const CORRELATION_HEADER = "streamlens-correlation-id";

function withId<T>(value: T, id: string): T {
  return JSON.parse(JSON.stringify(value).split("{{correlationId}}").join(id));
}

/** True when every field in `expected` is present and equal in `actual`. */
export function isSubset(actual: unknown, expected: unknown): boolean {
  if (expected === null || typeof expected !== "object") {
    return actual === expected;
  }
  if (Array.isArray(expected)) {
    return Array.isArray(actual) && expected.every((e, i) => isSubset(actual[i], e));
  }
  if (!actual || typeof actual !== "object") {
    return false;
  }
  const obj = actual as Record<string, unknown>;
  return Object.entries(expected).every(([k, v]) => isSubset(obj[k], v));
}

function parsed(text: string | null): unknown {
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function endOffsets(admin: Admin, topic: string): Promise<Record<number, string>> {
  const offsets = await admin.fetchTopicOffsets(topic);
  return Object.fromEntries(offsets.map((o) => [o.partition, o.high]));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function verifyFlow(
  kafka: Kafka,
  admin: Admin,
  rawSpec: VerifySpec,
  opts: VerifyOptions
): Promise<VerifyResult> {
  const started = Date.now();
  const correlationId = randomUUID();
  const spec = withId(rawSpec, correlationId);
  const deadline = started + Math.min(spec.timeoutMs ?? 10000, 60000);
  const keys = new Set(opts.redactKeys.map((k) => k.toLowerCase()));
  const expects = spec.expect ?? [];
  const empties = spec.expectEmpty ?? [];

  // 1. Snapshot end offsets, so only records after the fixture count.
  const before = new Map<string, Record<number, string>>();
  for (const topic of new Set([...expects.map((e) => e.topic), ...empties])) {
    before.set(topic, await endOffsets(admin, topic));
  }

  // 2. Produce the fixture.
  const producer = kafka.producer({ allowAutoTopicCreation: false });
  await producer.connect();
  let produced: { partition: number; offset: string };
  try {
    const value = typeof spec.input.value === "string" ? spec.input.value : JSON.stringify(spec.input.value);
    const [meta] = await producer.send({
      topic: spec.input.topic,
      messages: [
        {
          key: spec.input.key,
          value,
          headers: { ...spec.input.headers, [CORRELATION_HEADER]: correlationId },
        },
      ],
    });
    produced = { partition: meta.partition, offset: meta.baseOffset ?? "0" };
  } finally {
    await producer.disconnect();
  }
  const steps: VerifyStep[] = [
    {
      name: `produce ${spec.input.topic}`,
      pass: true,
      detail: `partition ${produced.partition}, offset ${produced.offset}`,
    },
  ];

  // 3. Wait for each expected record and the group commit, in parallel.
  const expectSteps = expects.map(async (e): Promise<VerifyStep> => {
    const seen: ConsumedMessage[] = [];
    let hit: ConsumedMessage | undefined;
    let done: () => void = () => undefined;
    const finished = new Promise<void>((r) => (done = r));
    const session = new MessageConsumerSession(
      kafka,
      admin,
      {
        clusterId: "verify",
        topic: e.topic,
        keyDeserializer: opts.resolver ? "schema-registry" : "auto",
        valueDeserializer: opts.resolver ? "schema-registry" : "auto",
        position: { type: "offsets", offsets: before.get(e.topic)! },
        maxMessages: 1000,
      },
      {
        onBatch: (batch) => {
          for (const m of batch) {
            const keyOk = e.key === undefined || m.key.text === e.key;
            if (!hit && keyOk && (e.match === undefined || isSubset(parsed(m.value.text), e.match))) {
              hit = m;
              done();
            } else if (seen.length < 3) {
              seen.push(m);
            }
          }
        },
        onStatus: (s) => {
          if (s.state === "error") done();
        },
      },
      opts.resolver
    );
    const timer = setTimeout(done, Math.max(deadline - Date.now(), 0));
    try {
      await session.start();
      await finished;
    } finally {
      clearTimeout(timer);
      await session.stop();
    }
    const name = `expect ${e.topic}`;
    if (hit) {
      return { name, pass: true, detail: `matched at partition ${hit.partition}, offset ${hit.offset}` };
    }
    return {
      name,
      pass: false,
      detail: seen.length
        ? `no matching record; ${seen.length} other record(s) arrived`
        : "no new record arrived before the timeout",
      seen: seen.map((m) => ({ partition: m.partition, offset: m.offset, key: m.key.text, value: field(m.value.text, keys) })),
    };
  });

  const groupStep = spec.group
    ? (async (): Promise<VerifyStep> => {
        const name = `group ${spec.group}`;
        for (;;) {
          const detail = await getConsumerGroupDetail(admin, "verify", spec.group!);
          const committed =
            detail.offsets.find((o) => o.topic === spec.input.topic && o.partition === produced.partition)
              ?.committedOffset ?? null;
          if (committed !== null && Number(committed) > Number(produced.offset)) {
            return { name, pass: true, detail: `committed ${committed} on partition ${produced.partition}` };
          }
          if (Date.now() >= deadline) {
            return {
              name,
              pass: false,
              detail: `did not commit past offset ${produced.offset} (committed: ${committed ?? "none"})`,
            };
          }
          await sleep(250);
        }
      })()
    : undefined;

  steps.push(...(await Promise.all(expectSteps)));
  if (groupStep) steps.push(await groupStep);

  // 4. Empty topics (DLQs): any growth since the snapshot fails.
  for (const topic of empties) {
    const after = await endOffsets(admin, topic);
    const added = Object.entries(after).reduce(
      (n, [p, high]) => n + Number(high) - Number(before.get(topic)![Number(p)] ?? 0),
      0
    );
    steps.push({
      name: `empty ${topic}`,
      pass: added === 0,
      detail: added === 0 ? "no new records" : `${added} new record(s)`,
    });
  }

  return {
    pass: steps.every((s) => s.pass),
    correlationId,
    durationMs: Date.now() - started,
    steps,
  };
}

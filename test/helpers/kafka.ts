import { Kafka, logLevel, type Admin, type Producer } from "kafkajs";

/**
 * Shared connection settings + helpers for the `src/` integration tests. These
 * point at the docker-compose stack (see docker-compose.yml): Kafka on
 * localhost:9092 and Schema Registry on localhost:8081.
 */

export const BROKER = process.env.STREAMLENS_TEST_BROKER ?? "localhost:9092";
export const SR_URL =
  process.env.STREAMLENS_TEST_SR ?? "http://localhost:8081";

/** A Kafka client with quiet logging and short retries for fast test runs. */
export function testKafka(clientId: string): Kafka {
  return new Kafka({
    clientId,
    brokers: [BROKER],
    logLevel: logLevel.NOTHING,
    retry: { retries: 3, initialRetryTime: 100 },
  });
}

/** Connects an admin client; caller disconnects. */
export async function connectAdmin(clientId = "e2e-admin"): Promise<Admin> {
  const admin = testKafka(clientId).admin();
  await admin.connect();
  return admin;
}

/** Produces messages to a topic via a short-lived producer. */
export async function produce(
  topic: string,
  messages: { key?: string; value: string }[],
  clientId = "e2e-producer"
): Promise<void> {
  const producer: Producer = testKafka(clientId).producer();
  await producer.connect();
  try {
    await producer.send({ topic, messages });
  } finally {
    await producer.disconnect();
  }
}

/** Unique-ish name so parallel/repeated runs don't collide. */
export function uniqueName(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e4)}`;
}

/** Polls until predicate is true or the timeout elapses. */
export async function waitFor(
  predicate: () => Promise<boolean> | boolean,
  { timeoutMs = 10000, intervalMs = 250 } = {}
): Promise<void> {
  const start = Date.now();
  for (;;) {
    if (await predicate()) {
      return;
    }
    if (Date.now() - start > timeoutMs) {
      throw new Error("waitFor timed out");
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}

/**
 * Drives a consumer group to a committed position by consuming `count`
 * messages then leaving. Leaves the group in the Empty state (members gone),
 * which is what the offset-reset tests require.
 */
export async function consumeAndCommit(
  topic: string,
  groupId: string,
  count: number,
  clientId = "e2e-consumer"
): Promise<void> {
  const consumer = testKafka(clientId).consumer({ groupId });
  await consumer.connect();
  await consumer.subscribe({ topic, fromBeginning: true });
  let seen = 0;
  await new Promise<void>(async (resolve) => {
    const done = setTimeout(resolve, 8000);
    await consumer.run({
      eachMessage: async () => {
        if (++seen >= count) {
          clearTimeout(done);
          resolve();
        }
      },
    });
  });
  await consumer.stop();
  await consumer.disconnect();
}

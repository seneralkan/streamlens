import type { Admin, ConfigEntries } from "kafkajs";
import { ConfigResourceTypes } from "kafkajs";
import type {
  CreateTopicRequest,
  PartitionDetail,
  TopicConfigChange,
  TopicConfigEntry,
  TopicConfigSource,
  TopicDetail,
  TopicSummary,
} from "../../shared/topic";

/**
 * Stateless helpers around the KafkaJS admin client for topic operations.
 * All functions accept a connected `Admin` so callers stay in control of the
 * connection lifecycle (owned by ClusterManager).
 */

/** Topics whose names start with two underscores are Kafka-internal. */
function isInternalTopic(name: string): boolean {
  return name.startsWith("__");
}

/** Lists topics with partition/replication summary, sorted by name. */
export async function listTopics(
  admin: Admin,
  includeInternal: boolean
): Promise<TopicSummary[]> {
  const { topics } = await admin.fetchTopicMetadata();
  return topics
    .map((t) => ({
      name: t.name,
      partitionCount: t.partitions.length,
      replicationFactor: t.partitions[0]?.replicas.length ?? 0,
      isInternal: isInternalTopic(t.name),
    }))
    .filter((t) => includeInternal || !t.isInternal)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Normalises a Kafka `ConfigSource` to the UI's coarser source buckets. */
export function mapConfigSource(source: number): TopicConfigSource {
  switch (source) {
    case 1:
      return "topic";
    case 2:
    case 3:
      return "dynamic-broker";
    case 4:
      return "static-broker";
    case 5:
      return "default";
    default:
      return "unknown";
  }
}

/** Maps describeConfigs entries to UI config entries, sorted by name. */
export function toConfigEntries(entries: ConfigEntries[]): TopicConfigEntry[] {
  return entries
    .map((c) => ({
      name: c.configName,
      value: c.configValue,
      source: mapConfigSource(c.configSource),
      isDefault: c.isDefault,
      isReadOnly: c.readOnly,
      isSensitive: c.isSensitive,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Fetches partition placement, offsets and configs for a single topic. */
export async function getTopicDetail(
  admin: Admin,
  clusterId: string,
  topic: string
): Promise<TopicDetail> {
  const [{ topics }, offsets, configResponse] = await Promise.all([
    admin.fetchTopicMetadata({ topics: [topic] }),
    admin.fetchTopicOffsets(topic),
    admin.describeConfigs({
      includeSynonyms: false,
      resources: [{ type: ConfigResourceTypes.TOPIC, name: topic }],
    }),
  ]);

  const metadata = topics.find((t) => t.name === topic);
  const offsetByPartition = new Map(offsets.map((o) => [o.partition, o]));

  const partitions: PartitionDetail[] = (metadata?.partitions ?? [])
    .map((p) => {
      const o = offsetByPartition.get(p.partitionId);
      const low = o?.low ?? "0";
      const high = o?.high ?? "0";
      return {
        partition: p.partitionId,
        leader: p.leader,
        replicas: p.replicas,
        isr: p.isr,
        offlineReplicas: p.offlineReplicas ?? [],
        low,
        high,
        messageCount: Math.max(0, Number(high) - Number(low)),
      };
    })
    .sort((a, b) => a.partition - b.partition);

  const resource = configResponse.resources.find(
    (r) => r.resourceName === topic
  );
  const configs = toConfigEntries(resource?.configEntries ?? []);

  const totalMessages = partitions.reduce((sum, p) => sum + p.messageCount, 0);

  return {
    clusterId,
    name: topic,
    isInternal: isInternalTopic(topic),
    partitions,
    configs,
    totalMessages,
  };
}

/** Creates a topic and waits for it to be established on the brokers. */
export async function createTopic(
  admin: Admin,
  req: CreateTopicRequest
): Promise<boolean> {
  return admin.createTopics({
    validateOnly: false,
    waitForLeaders: true,
    topics: [
      {
        topic: req.name,
        numPartitions: req.numPartitions,
        replicationFactor: req.replicationFactor,
        configEntries: req.configs.map((c) => ({
          name: c.name,
          value: c.value,
        })),
      },
    ],
  });
}

/** Deletes a topic. */
export async function deleteTopic(admin: Admin, topic: string): Promise<void> {
  await admin.deleteTopics({ topics: [topic] });
}

/** Applies topic-level config overrides via alterConfigs. */
export async function updateTopicConfigs(
  admin: Admin,
  topic: string,
  changes: TopicConfigChange[]
): Promise<void> {
  if (changes.length === 0) {
    return;
  }
  await admin.alterConfigs({
    validateOnly: false,
    resources: [
      {
        type: ConfigResourceTypes.TOPIC,
        name: topic,
        configEntries: changes.map((c) => ({ name: c.name, value: c.value })),
      },
    ],
  });
}

import type { Admin } from "kafkajs";
import { ConfigResourceTypes } from "kafkajs";
import type { TopicConfigEntry } from "../../shared/topic";
import { toConfigEntries } from "./topicService";

/**
 * Fetches a broker's configuration (static, dynamic and default values).
 * Brokers are addressed by node id, as Kafka's BROKER config resource expects.
 */
export async function getBrokerConfigs(
  admin: Admin,
  brokerId: number
): Promise<TopicConfigEntry[]> {
  const name = String(brokerId);
  const response = await admin.describeConfigs({
    includeSynonyms: false,
    resources: [{ type: ConfigResourceTypes.BROKER, name }],
  });
  const resource = response.resources.find((r) => r.resourceName === name);
  return toConfigEntries(resource?.configEntries ?? []);
}

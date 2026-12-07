import { describe, expect, it } from "vitest";
import { Kafka, logLevel } from "kafkajs";
import { describeClusterMetadata } from "../src/kafka/metadataService";
import { BROKER } from "./helpers/kafka";

const kafka = (broker: string) =>
  new Kafka({ clientId: "e2e-metadata", brokers: [broker], logLevel: logLevel.NOTHING });

/**
 * The default stack is single-node combined KRaft. The multi-node and
 * ZooKeeper stacks are opt-in compose profiles (see docker-compose.yml):
 *   STREAMLENS_TEST_KRAFT_QUORUM=localhost:39092 STREAMLENS_TEST_ZK=localhost:49092
 */
const QUORUM = process.env.STREAMLENS_TEST_KRAFT_QUORUM;
const ZK = process.env.STREAMLENS_TEST_ZK;

describe("cluster metadata (e2e)", () => {
  it("single-node KRaft: one combined voter that is the controller", async () => {
    const m = await describeClusterMetadata(kafka(BROKER), "c");
    expect(m.mode).toBe("kraft");
    expect(m.quorumStatus).toBe("ok");
    expect(m.quorum?.nodes).toMatchObject([{ nodeId: 1, voter: true, role: "combined", lag: 0 }]);
    expect(m.controllerId).toBe(1);
    expect(m.features.map((f) => f.name)).toContain("metadata.version");
  });

  it.skipIf(!QUORUM)("multi-node KRaft: 3 controllers, 2 brokers, leader is a controller", async () => {
    const m = await describeClusterMetadata(kafka(QUORUM!), "c");
    expect(m.mode).toBe("kraft");
    expect(m.evidence).toEqual(["describeQuorum", "metadataVersion"]);
    const roles = Object.fromEntries(m.quorum!.nodes.map((n) => [n.nodeId, n.role]));
    expect(roles).toEqual({ 1: "controller", 2: "controller", 3: "controller", 4: "broker", 5: "broker" });
    expect([1, 2, 3]).toContain(m.controllerId);
    expect(m.quorum!.nodes.find((n) => n.nodeId === 1)?.endpoints).toEqual(["controller-1:9093"]);
  });

  it.skipIf(!ZK)("ZooKeeper: detected from ZK-only APIs, no quorum request sent", async () => {
    const m = await describeClusterMetadata(kafka(ZK!), "c");
    expect(m).toMatchObject({ mode: "zookeeper", evidence: ["zkApis"], quorumStatus: "unsupported", controllerId: 1 });
    expect(m.quorum).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { buildMetadata, type MetadataInput } from "../src/kafka/metadataService";

const base: MetadataInput = {
  clusterId: "c",
  apiKeys: [0, 1, 3, 18, 55],
  brokerIds: [1, 4],
  metadataControllerId: 4,
  features: [{ name: "metadata.version", minVersion: 21, maxVersion: 21 }],
  quorum: {
    errorCode: 0,
    leaderId: 2,
    leaderEpoch: 5,
    highWatermark: 50,
    voters: [{ nodeId: 1, logEndOffset: 50 }, { nodeId: 2, logEndOffset: 50 }],
    observers: [{ nodeId: 4, logEndOffset: 45 }],
    endpoints: {},
  },
  quorumStatus: "ok",
  now: new Date(0),
};

describe("buildMetadata", () => {
  it("uses the quorum leader as controller and classifies roles", () => {
    const m = buildMetadata(base);
    expect(m.mode).toBe("kraft");
    expect(m.controllerId).toBe(2); // not the Metadata API's random broker 4
    expect(m.quorum!.nodes.map((n) => [n.nodeId, n.role, n.lag])).toEqual([
      [1, "combined", 0],
      [2, "controller", 0],
      [4, "broker", 5],
    ]);
  });

  it("reports mixed ZK + KRaft evidence as unknown (migration)", () => {
    const m = buildMetadata({ ...base, apiKeys: [...base.apiKeys, 4], quorum: undefined, quorumStatus: "unsupported" });
    expect(m).toMatchObject({ mode: "unknown", evidence: ["metadataVersion", "zkApis"], controllerId: undefined });
  });

  it("uses the Metadata API controller on ZooKeeper", () => {
    const m = buildMetadata({ ...base, apiKeys: [4, 5, 6, 7], features: [], quorum: undefined, quorumStatus: "unsupported" });
    expect(m).toMatchObject({ mode: "zookeeper", controllerId: 4 });
  });
});

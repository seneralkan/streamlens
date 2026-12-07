import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import ClusterMetadataView from "./ClusterMetadataView";
import type { ClusterMetadata } from "../../../shared/cluster";
import { renderWithI18n } from "../test/utils";

const KRAFT: ClusterMetadata = {
  clusterId: "c1",
  mode: "kraft",
  evidence: ["describeQuorum", "metadataVersion"],
  controllerId: 3,
  quorum: {
    leaderId: 3,
    leaderEpoch: 1,
    highWatermark: 100,
    nodes: [
      { nodeId: 1, voter: true, role: "controller", logEndOffset: 100, lag: 0, lastFetchTimestamp: 1_000, endpoints: ["controller-1:9093"] },
      { nodeId: 3, voter: true, role: "controller", logEndOffset: 100, lag: 0, lastFetchTimestamp: 20_000 },
      { nodeId: 4, voter: false, role: "broker", logEndOffset: 97, lag: 3, lastFetchTimestamp: 20_000 },
    ],
  },
  features: [{ name: "metadata.version", minVersion: 21, maxVersion: 21 }],
  quorumStatus: "ok",
  fetchedAt: new Date(0).toISOString(),
};

describe("ClusterMetadataView", () => {
  it("shows quorum roles, leader, lag and staleness", () => {
    renderWithI18n(<ClusterMetadataView clusterId="c1" metadata={KRAFT} />);
    expect(screen.getByText("KRaft")).toBeInTheDocument();
    expect(screen.getByText("leader")).toBeInTheDocument();
    expect(screen.getByText("stale")).toBeInTheDocument(); // node 1 fetched 19s before the freshest
    expect(screen.getByText("lagging")).toBeInTheDocument(); // node 4
    expect(screen.getByText("controller-1:9093")).toBeInTheDocument();
    expect(screen.getByText("metadata.version")).toBeInTheDocument();
  });

  it("shows the ZooKeeper banner without a quorum table", () => {
    renderWithI18n(
      <ClusterMetadataView
        clusterId="c1"
        metadata={{ ...KRAFT, mode: "zookeeper", evidence: ["zkApis"], quorum: undefined, features: [], quorumStatus: "unsupported" }}
      />
    );
    expect(screen.getByText("ZooKeeper mode")).toBeInTheDocument();
    expect(screen.queryByText("Metadata quorum")).not.toBeInTheDocument();
  });
});

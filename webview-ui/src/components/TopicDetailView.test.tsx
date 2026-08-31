import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import TopicDetailView from "../components/TopicDetailView";
import type { TopicDetail } from "../../../shared/topic";
import type { TopicSchemas } from "../../../shared/schema";
import { renderWithI18n } from "../test/utils";

const DETAIL: TopicDetail = {
  clusterId: "c1",
  name: "orders",
  isInternal: false,
  totalMessages: 42,
  partitions: [
    {
      partition: 0,
      leader: 1,
      replicas: [1],
      isr: [1],
      offlineReplicas: [],
      low: "0",
      high: "42",
      messageCount: 42,
    },
  ],
  configs: [
    {
      name: "retention.ms",
      value: "600000",
      source: "topic",
      isDefault: false,
      isReadOnly: false,
      isSensitive: false,
    },
  ],
};

describe("TopicDetailView", () => {
  it("renders the topic name, partition and config", () => {
    renderWithI18n(
      <TopicDetailView clusterId="c1" topic="orders" detail={DETAIL} />
    );
    expect(screen.getAllByText("orders").length).toBeGreaterThan(0);
    expect(screen.getByText("retention.ms")).toBeInTheDocument();
    expect(screen.getByDisplayValue("600000")).toBeInTheDocument();
  });

  it("shows the associated schema subject when present", () => {
    const schema: TopicSchemas = {
      topic: "orders",
      registryConfigured: true,
      value: {
        id: 1,
        subject: "orders-value",
        version: 1,
        schemaType: "AVRO",
        schema: '{"type":"record","name":"O","fields":[]}',
        references: [],
      },
    };
    renderWithI18n(
      <TopicDetailView
        clusterId="c1"
        topic="orders"
        detail={DETAIL}
        schema={schema}
      />
    );
    expect(screen.getByText("orders-value")).toBeInTheDocument();
  });
});

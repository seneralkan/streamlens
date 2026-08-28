import { describe, expect, it } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import ConsumerGroupDetailView from "../components/ConsumerGroupDetailView";
import type { ConsumerGroupDetail } from "../../../shared/consumerGroup";
import { renderWithI18n, postedMessages } from "../test/utils";

const DETAIL: ConsumerGroupDetail = {
  clusterId: "c1",
  groupId: "orders-consumer",
  state: "Empty",
  protocol: "range",
  protocolType: "consumer",
  totalLag: 6,
  hasActiveMembers: false,
  members: [],
  offsets: [
    {
      topic: "orders",
      partition: 0,
      committedOffset: "4",
      startOffset: "0",
      endOffset: "10",
      lag: 6,
    },
  ],
};

describe("ConsumerGroupDetailView", () => {
  it("shows a loading state until the matching detail arrives", () => {
    renderWithI18n(
      <ConsumerGroupDetailView clusterId="c1" groupId="orders-consumer" />
    );
    expect(screen.getByText(/loading consumer group/i)).toBeInTheDocument();
  });

  it("renders lag, ownership and the partition table", () => {
    renderWithI18n(
      <ConsumerGroupDetailView
        clusterId="c1"
        groupId="orders-consumer"
        detail={DETAIL}
      />
    );
    expect(screen.getByText("orders-consumer")).toBeInTheDocument();
    expect(screen.getByText(/partition ownership/i)).toBeInTheDocument();
    expect(screen.getByText(/lag by offset/i)).toBeInTheDocument();
    // Offset table shows the committed/end/lag numbers.
    expect(screen.getByText("10")).toBeInTheDocument();
  });

  it("posts previewOffsetReset from the reset panel", async () => {
    renderWithI18n(
      <ConsumerGroupDetailView
        clusterId="c1"
        groupId="orders-consumer"
        detail={DETAIL}
      />
    );
    await userEvent.click(screen.getByRole("button", { name: /reset offset/i }));
    await userEvent.click(screen.getByRole("button", { name: /^preview$/i }));
    const posted = postedMessages.find(
      (m): m is { command: string; payload: { groupId: string; mode: string } } =>
        typeof m === "object" &&
        m !== null &&
        (m as { command?: string }).command === "previewOffsetReset"
    );
    expect(posted?.payload.groupId).toBe("orders-consumer");
    expect(posted?.payload.mode).toBe("earliest");
  });

  it("shows a result banner for the group", () => {
    renderWithI18n(
      <ConsumerGroupDetailView
        clusterId="c1"
        groupId="orders-consumer"
        detail={DETAIL}
        result={{ ok: true, message: "3 partitions reset", groupId: "orders-consumer" }}
      />
    );
    expect(screen.getByText(/3 partitions reset/i)).toBeInTheDocument();
  });
});

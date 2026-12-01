import { describe, expect, it } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import BrokerDetailView from "../components/BrokerDetailView";
import type { BrokerDetail } from "../../../shared/cluster";
import { renderWithI18n, postedMessages } from "../test/utils";

const DETAIL: BrokerDetail = {
  clusterId: "c1",
  nodeId: 1,
  host: "localhost",
  port: 9092,
  isController: true,
  configs: [
    {
      name: "log.retention.hours",
      value: "168",
      source: "default",
      isDefault: true,
      isReadOnly: true,
      isSensitive: false,
    },
    {
      name: "num.partitions",
      value: "3",
      source: "static-broker",
      isDefault: false,
      isReadOnly: true,
      isSensitive: false,
    },
    {
      name: "ssl.keystore.password",
      value: "secret",
      source: "static-broker",
      isDefault: false,
      isReadOnly: true,
      isSensitive: true,
    },
  ],
};

describe("BrokerDetailView", () => {
  it("shows a loading state for another broker's data", () => {
    renderWithI18n(<BrokerDetailView clusterId="c1" brokerId={2} detail={DETAIL} />);
    expect(screen.getByText(/loading broker/i)).toBeInTheDocument();
  });

  it("renders configs and masks sensitive values", () => {
    renderWithI18n(<BrokerDetailView clusterId="c1" brokerId={1} detail={DETAIL} />);
    expect(screen.getByText("Broker 1")).toBeInTheDocument();
    expect(screen.getByText("log.retention.hours")).toBeInTheDocument();
    expect(screen.getByText("ssl.keystore.password")).toBeInTheDocument();
    expect(screen.queryByText("secret")).not.toBeInTheDocument();
  });

  it("hides defaults when 'Overridden only' is checked", async () => {
    renderWithI18n(<BrokerDetailView clusterId="c1" brokerId={1} detail={DETAIL} />);
    await userEvent.click(screen.getByLabelText(/overridden only/i));
    expect(screen.queryByText("log.retention.hours")).not.toBeInTheDocument();
    expect(screen.getByText("num.partitions")).toBeInTheDocument();
  });

  it("does not match sensitive values in the filter", async () => {
    renderWithI18n(<BrokerDetailView clusterId="c1" brokerId={1} detail={DETAIL} />);
    await userEvent.type(screen.getByPlaceholderText(/filter configs/i), "secret");
    expect(screen.queryByText("ssl.keystore.password")).not.toBeInTheDocument();
  });

  it("shows a load error and requests a refresh", async () => {
    renderWithI18n(
      <BrokerDetailView
        clusterId="c1"
        brokerId={1}
        detail={{ ...DETAIL, configs: [], error: "boom" }}
      />
    );
    expect(screen.getByText("boom")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /refresh/i }));
    expect(postedMessages).toContainEqual({
      command: "requestBrokerDetail",
      payload: { clusterId: "c1", brokerId: 1 },
    });
  });
});

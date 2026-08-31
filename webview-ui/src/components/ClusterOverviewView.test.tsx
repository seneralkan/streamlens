import { describe, expect, it } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import ClusterOverviewView from "../components/ClusterOverviewView";
import type { ClusterOverview } from "../../../shared/cluster";
import { renderWithI18n, postedMessages } from "../test/utils";

const CONNECTED: ClusterOverview = {
  id: "c1",
  name: "local-kafka",
  status: "connected",
  securityProtocol: "PLAINTEXT",
  clusterId: "abc123",
  controllerId: 1,
  brokers: [{ nodeId: 1, host: "localhost", port: 9092, isController: true }],
};

describe("ClusterOverviewView", () => {
  it("shows a loading state without an overview", () => {
    renderWithI18n(<ClusterOverviewView />);
    expect(screen.getByText(/loading overview/i)).toBeInTheDocument();
  });

  it("renders cluster name, broker row and a coffee link", () => {
    renderWithI18n(<ClusterOverviewView overview={CONNECTED} />);
    expect(screen.getByText("local-kafka")).toBeInTheDocument();
    expect(screen.getByText("localhost")).toBeInTheDocument();
    expect(screen.getByText("9092")).toBeInTheDocument();
    const coffee = screen.getByRole("link", { name: /buy me a coffee/i });
    expect(coffee).toHaveAttribute(
      "href",
      "https://buymeacoffee.com/seneralkan"
    );
  });

  it("requests a refresh when Refresh is clicked", async () => {
    renderWithI18n(<ClusterOverviewView overview={CONNECTED} />);
    await userEvent.click(screen.getByRole("button", { name: /refresh/i }));
    expect(postedMessages).toContainEqual({
      command: "requestOverview",
      payload: { clusterId: "c1" },
    });
  });

  it("posts disconnect for a connected cluster", async () => {
    renderWithI18n(<ClusterOverviewView overview={CONNECTED} />);
    await userEvent.click(screen.getByRole("button", { name: /disconnect/i }));
    expect(postedMessages).toContainEqual({
      command: "disconnectCluster",
      payload: { clusterId: "c1" },
    });
  });
});

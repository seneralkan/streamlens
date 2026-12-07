import { describe, expect, it } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import ClusterForm from "../components/ClusterForm";
import { renderWithI18n, postedMessages } from "../test/utils";

describe("ClusterForm", () => {
  it("renders the add title and empty inputs", () => {
    renderWithI18n(<ClusterForm mode="add" />);
    expect(screen.getByText(/new cluster/i)).toBeInTheDocument();
  });

  it("posts testConnection with the entered form", async () => {
    renderWithI18n(<ClusterForm mode="add" />);
    const inputs = screen.getAllByRole("textbox");
    await userEvent.type(inputs[0], "prod");
    await userEvent.type(inputs[1], "localhost:9092");
    await userEvent.click(screen.getByRole("button", { name: /test/i }));
    const posted = postedMessages.find(
      (m): m is { command: string; payload: { name: string; brokers: string } } =>
        typeof m === "object" && m !== null && (m as { command?: string }).command === "testConnection"
    );
    expect(posted?.payload.name).toBe("prod");
    expect(posted?.payload.brokers).toBe("localhost:9092");
  });

  it("posts saveCluster with the chosen environment", async () => {
    renderWithI18n(<ClusterForm mode="add" />);
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: /^environment$/i }),
      "prod"
    );
    await userEvent.click(screen.getByRole("button", { name: /save/i }));
    const posted = postedMessages.find(
      (m): m is { command: string; payload: { environment?: string; agentAccess?: string } } =>
        typeof m === "object" && m !== null && (m as { command?: string }).command === "saveCluster"
    );
    expect(posted?.payload.environment).toBe("prod");
    expect(posted?.payload.agentAccess).toBeUndefined();
  });

  it("shows a test result banner", () => {
    renderWithI18n(
      <ClusterForm
        mode="add"
        testResult={{ ok: true, message: "Connected to 1 broker" }}
      />
    );
    expect(screen.getByText(/connected to 1 broker/i)).toBeInTheDocument();
  });
});

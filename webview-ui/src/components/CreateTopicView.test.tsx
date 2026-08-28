import { describe, expect, it } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import CreateTopicView from "../components/CreateTopicView";
import { renderWithI18n, postedMessages } from "../test/utils";

describe("CreateTopicView", () => {
  it("validates a required topic name before posting", async () => {
    renderWithI18n(<CreateTopicView clusterId="c1" />);
    await userEvent.click(screen.getByRole("button", { name: /^create$/i }));
    expect(
      postedMessages.some(
        (m) => (m as { command?: string }).command === "createTopic"
      )
    ).toBe(false);
  });

  it("posts createTopic with the entered values", async () => {
    renderWithI18n(<CreateTopicView clusterId="c1" />);
    const nameInput = screen.getByPlaceholderText(/orders|topic|my-/i);
    await userEvent.type(nameInput, "payments");
    await userEvent.click(screen.getByRole("button", { name: /^create$/i }));
    const posted = postedMessages.find(
      (m): m is { command: string; payload: { name: string; clusterId: string } } =>
        (m as { command?: string }).command === "createTopic"
    );
    expect(posted?.payload.name).toBe("payments");
    expect(posted?.payload.clusterId).toBe("c1");
  });

  it("shows an action result banner", () => {
    renderWithI18n(
      <CreateTopicView
        clusterId="c1"
        result={{ ok: false, message: "Topic already exists" }}
      />
    );
    expect(screen.getByText(/topic already exists/i)).toBeInTheDocument();
  });
});

import { describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import MessageViewer from "../components/MessageViewer";
import type { ConsumedMessage } from "../../../shared/message";
import { renderWithI18n } from "../test/utils";

const noop = () => undefined;

const MESSAGES: ConsumedMessage[] = [
  {
    partition: 0,
    offset: "5",
    timestamp: "1700000000000",
    key: { text: "k1", format: "string" },
    value: { text: '{"a":1}', format: "json" },
    headers: [{ key: "trace", value: "abc" }],
    size: 20,
  },
];

describe("MessageViewer", () => {
  it("renders the topic and start button", () => {
    renderWithI18n(
      <MessageViewer
        clusterId="c1"
        topic="orders"
        messages={[]}
        bufferLimit={100}
        onStart={noop}
        onStop={noop}
        onClear={noop}
        onBufferLimitChange={noop}
      />
    );
    expect(screen.getByText("orders")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /start consuming/i })
    ).toBeInTheDocument();
  });

  it("calls onStart with the topic when Start is clicked", async () => {
    const onStart = vi.fn();
    renderWithI18n(
      <MessageViewer
        clusterId="c1"
        topic="orders"
        messages={[]}
        bufferLimit={100}
        onStart={onStart}
        onStop={noop}
        onClear={noop}
        onBufferLimitChange={noop}
      />
    );
    await userEvent.click(
      screen.getByRole("button", { name: /start consuming/i })
    );
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onStart.mock.calls[0][0]).toMatchObject({ topic: "orders" });
  });

  it("renders consumed messages and shows headers when a row is opened", async () => {
    renderWithI18n(
      <MessageViewer
        clusterId="c1"
        topic="orders"
        messages={MESSAGES}
        bufferLimit={100}
        onStart={noop}
        onStop={noop}
        onClear={noop}
        onBufferLimitChange={noop}
      />
    );
    // The key is visible in the table row.
    expect(screen.getByText("k1")).toBeInTheDocument();
    // Opening the row reveals the detail pane with headers.
    await userEvent.click(screen.getByText("k1"));
    expect(screen.getByText(/trace/)).toBeInTheDocument();
  });
});

import { describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import ProducerView from "../components/ProducerView";
import type { TopicSchemas } from "../../../shared/schema";
import { renderWithI18n } from "../test/utils";

const noop = () => undefined;

describe("ProducerView", () => {
  it("renders the topic and produce button", () => {
    renderWithI18n(
      <ProducerView
        clusterId="c1"
        topic="orders"
        records={[]}
        onProduce={noop}
        onStop={noop}
        onClear={noop}
      />
    );
    expect(screen.getByText("orders")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /produce/i })).toBeInTheDocument();
  });

  it("calls onProduce with the topic when Produce is clicked", async () => {
    const onProduce = vi.fn();
    renderWithI18n(
      <ProducerView
        clusterId="c1"
        topic="orders"
        records={[]}
        onProduce={onProduce}
        onStop={noop}
        onClear={noop}
      />
    );
    await userEvent.click(screen.getByRole("button", { name: /produce/i }));
    expect(onProduce).toHaveBeenCalledTimes(1);
    expect(onProduce.mock.calls[0][0]).toMatchObject({
      clusterId: "c1",
      topic: "orders",
    });
  });

  it("shows the value schema subject when the registry is configured", () => {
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
      <ProducerView
        clusterId="c1"
        topic="orders"
        records={[]}
        schema={schema}
        onProduce={noop}
        onStop={noop}
        onClear={noop}
      />
    );
    expect(screen.getByText("orders-value")).toBeInTheDocument();
  });
});

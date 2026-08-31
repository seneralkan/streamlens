import { describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import ProducerView from "../components/ProducerView";
import type { TopicSchemas } from "../../../shared/schema";
import type { ProducerPreset } from "../../../shared/message";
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
        presets={[]}
        onSavePreset={noop}
        onDeletePreset={noop}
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
        presets={[]}
        onSavePreset={noop}
        onDeletePreset={noop}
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
        presets={[]}
        onSavePreset={noop}
        onDeletePreset={noop}
      />
    );
    expect(screen.getByText("orders-value")).toBeInTheDocument();
  });

  it("saves the current event as a named preset", async () => {
    const onSavePreset = vi.fn();
    renderWithI18n(
      <ProducerView
        clusterId="c1"
        topic="orders"
        records={[]}
        onProduce={noop}
        onStop={noop}
        onClear={noop}
        presets={[]}
        onSavePreset={onSavePreset}
        onDeletePreset={noop}
      />
    );
    await userEvent.click(screen.getByRole("button", { name: /save preset/i }));
    await userEvent.type(
      screen.getByPlaceholderText(/preset name/i),
      "my-event"
    );
    await userEvent.click(screen.getByRole("button", { name: /^save$/i }));
    expect(onSavePreset).toHaveBeenCalledTimes(1);
    expect(onSavePreset.mock.calls[0][0]).toMatchObject({ name: "my-event" });
  });

  it("loads a saved preset into the form", async () => {
    const preset: ProducerPreset = {
      id: "p1",
      name: "order-42",
      createdAt: Date.now(),
      keySerializer: "string",
      valueSerializer: "json",
      key: "k-42",
      value: '{"id":42}',
      headers: [],
      headersMode: "pairs",
      headersJson: "",
      partition: "",
      compression: "none",
      acks: "all",
    };
    renderWithI18n(
      <ProducerView
        clusterId="c1"
        topic="orders"
        records={[]}
        onProduce={noop}
        onStop={noop}
        onClear={noop}
        presets={[preset]}
        onSavePreset={noop}
        onDeletePreset={noop}
      />
    );
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: /presets/i }),
      "p1"
    );
    await userEvent.click(screen.getByRole("button", { name: /^load$/i }));
    // The preset's key value is now in the key input.
    expect(screen.getByDisplayValue("k-42")).toBeInTheDocument();
  });
});

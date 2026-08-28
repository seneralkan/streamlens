import { describe, expect, it } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import SchemaRegistryView from "../components/SchemaRegistryView";
import type { SubjectSummary } from "../../../shared/schema";
import { renderWithI18n, postedMessages } from "../test/utils";

const SUBJECTS: SubjectSummary[] = [
  { subject: "orders-value", latestVersion: 2, schemaType: "AVRO" },
  { subject: "payments-value", latestVersion: 1, schemaType: "PROTOBUF" },
];

describe("SchemaRegistryView", () => {
  it("lists registered subjects", () => {
    renderWithI18n(<SchemaRegistryView clusterId="c1" subjects={SUBJECTS} />);
    expect(screen.getByText("orders-value")).toBeInTheDocument();
    expect(screen.getByText("payments-value")).toBeInTheDocument();
  });

  it("shows an error banner when the registry request failed", () => {
    renderWithI18n(
      <SchemaRegistryView
        clusterId="c1"
        error="Schema Registry unreachable"
      />
    );
    expect(screen.getByText(/unreachable/i)).toBeInTheDocument();
  });

  it("requests a refresh of the subject list", async () => {
    renderWithI18n(<SchemaRegistryView clusterId="c1" subjects={SUBJECTS} />);
    await userEvent.click(screen.getByRole("button", { name: /refresh/i }));
    expect(
      postedMessages.some(
        (m) => (m as { command?: string }).command === "requestSubjects"
      )
    ).toBe(true);
  });
});

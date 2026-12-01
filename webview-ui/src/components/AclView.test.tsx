import { describe, expect, it } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import AclView from "../components/AclView";
import type { AclList } from "../../../shared/acl";
import { renderWithI18n, postedMessages } from "../test/utils";

const ACLS: AclList = {
  clusterId: "c1",
  status: "ok",
  bindings: [
    {
      resourceType: "TOPIC",
      resourceName: "orders",
      patternType: "LITERAL",
      principal: "User:alice",
      host: "*",
      operation: "READ",
      permission: "ALLOW",
    },
    {
      resourceType: "GROUP",
      resourceName: "billing-",
      patternType: "PREFIXED",
      principal: "User:bob",
      host: "*",
      operation: "READ",
      permission: "DENY",
    },
  ],
};

describe("AclView", () => {
  it("shows a loading state without data", () => {
    renderWithI18n(<AclView clusterId="c1" />);
    expect(screen.getByText(/loading acls/i)).toBeInTheDocument();
  });

  it("lists bindings with pattern tags and counts", () => {
    renderWithI18n(<AclView clusterId="c1" acls={ACLS} />);
    expect(screen.getByText("User:alice")).toBeInTheDocument();
    expect(screen.getByText("User:bob")).toBeInTheDocument();
    expect(screen.getByText("PREFIXED")).toBeInTheDocument();
  });

  it("filters by principal text and by permission", async () => {
    renderWithI18n(<AclView clusterId="c1" acls={ACLS} />);
    await userEvent.type(screen.getByPlaceholderText(/filter by principal/i), "alice");
    expect(screen.getByText("User:alice")).toBeInTheDocument();
    expect(screen.queryByText("User:bob")).not.toBeInTheDocument();

    await userEvent.clear(screen.getByPlaceholderText(/filter by principal/i));
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: /permission/i }),
      "DENY"
    );
    expect(screen.queryByText("User:alice")).not.toBeInTheDocument();
    expect(screen.getByText("User:bob")).toBeInTheDocument();
  });

  it("explains a cluster without an authorizer instead of failing", () => {
    renderWithI18n(
      <AclView
        clusterId="c1"
        acls={{ clusterId: "c1", status: "securityDisabled", bindings: [] }}
      />
    );
    expect(screen.getByText(/no authorizer configured/i)).toBeInTheDocument();
  });

  it("warns when the principal may not describe ACLs", () => {
    renderWithI18n(
      <AclView
        clusterId="c1"
        acls={{ clusterId: "c1", status: "unauthorized", bindings: [] }}
      />
    );
    expect(screen.getByText(/not allowed to list acls/i)).toBeInTheDocument();
  });

  it("requests ACLs again on refresh", async () => {
    renderWithI18n(<AclView clusterId="c1" acls={ACLS} />);
    await userEvent.click(screen.getByRole("button", { name: /refresh/i }));
    expect(postedMessages).toContainEqual({
      command: "requestAcls",
      payload: { clusterId: "c1" },
    });
  });
});

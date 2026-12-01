import { describe, expect, it } from "vitest";
import type { Admin } from "kafkajs";
import { describeClusterAcls } from "../src/kafka/aclService";

/** An admin whose describeAcls rejects like a KafkaJS protocol error. */
function failingAdmin(type: string | undefined, message = "boom"): Admin {
  return {
    describeAcls: async () => {
      throw Object.assign(new Error(message), { type });
    },
  } as unknown as Admin;
}

/** No-broker unit coverage for the "can't list ACLs" outcomes. */
describe("describeClusterAcls error handling", () => {
  it("reports a cluster without an authorizer as securityDisabled", async () => {
    const result = await describeClusterAcls(
      failingAdmin("SECURITY_DISABLED"),
      "c1"
    );
    expect(result).toEqual({
      clusterId: "c1",
      status: "securityDisabled",
      bindings: [],
    });
  });

  it("reports a missing DESCRIBE grant as unauthorized", async () => {
    const result = await describeClusterAcls(
      failingAdmin("CLUSTER_AUTHORIZATION_FAILED"),
      "c1"
    );
    expect(result.status).toBe("unauthorized");
  });

  it("passes any other failure through as an error message", async () => {
    const result = await describeClusterAcls(
      failingAdmin(undefined, "Connection timeout"),
      "c1"
    );
    expect(result).toMatchObject({ status: "error", error: "Connection timeout" });
  });
});

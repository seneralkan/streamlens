import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AclOperationTypes,
  AclPermissionTypes,
  AclResourceTypes,
  ResourcePatternTypes,
  type Admin,
} from "kafkajs";
import { describeClusterAcls } from "../src/kafka/aclService";
import { getBrokerConfigs } from "../src/kafka/brokerService";
import { connectAdmin, uniqueName } from "./helpers/kafka";

/**
 * Integration coverage for the read-only cluster admin views against the
 * docker-compose broker (KRaft, StandardAuthorizer, node id 1).
 */
describe("cluster admin (e2e)", () => {
  let admin: Admin;
  const principal = `User:${uniqueName("e2e-acl")}`;
  const topicPrefix = uniqueName("e2e-acl-topic");
  const acls = [
    {
      resourceType: AclResourceTypes.TOPIC,
      resourceName: topicPrefix,
      resourcePatternType: ResourcePatternTypes.PREFIXED,
      principal,
      host: "*",
      operation: AclOperationTypes.READ,
      permissionType: AclPermissionTypes.ALLOW,
    },
    {
      resourceType: AclResourceTypes.GROUP,
      resourceName: "billing",
      resourcePatternType: ResourcePatternTypes.LITERAL,
      principal,
      host: "*",
      operation: AclOperationTypes.DESCRIBE,
      permissionType: AclPermissionTypes.DENY,
    },
  ];

  beforeAll(async () => {
    admin = await connectAdmin("e2e-cluster-admin");
    await admin.createAcls({ acl: acls });
  });

  afterAll(async () => {
    await admin
      .deleteAcls({ filters: acls.map((a) => ({ ...a })) })
      .catch(() => undefined);
    await admin.disconnect();
  });

  it("lists ACL bindings with readable names", async () => {
    const result = await describeClusterAcls(admin, "test-cluster");
    expect(result.status).toBe("ok");
    const mine = result.bindings.filter((b) => b.principal === principal);
    expect(mine).toEqual(
      expect.arrayContaining([
        {
          resourceType: "TOPIC",
          resourceName: topicPrefix,
          patternType: "PREFIXED",
          principal,
          host: "*",
          operation: "READ",
          permission: "ALLOW",
        },
        {
          resourceType: "GROUP",
          resourceName: "billing",
          patternType: "LITERAL",
          principal,
          host: "*",
          operation: "DESCRIBE",
          permission: "DENY",
        },
      ])
    );
    expect(mine).toHaveLength(2);
  });

  it("reads a broker's configuration by node id", async () => {
    const configs = await getBrokerConfigs(admin, 1);
    expect(configs.length).toBeGreaterThan(50);
    const names = configs.map((c) => c.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    const authorizer = configs.find((c) => c.name === "authorizer.class.name");
    expect(authorizer?.value).toContain("StandardAuthorizer");
    expect(authorizer?.source).toBe("static-broker");
  });
});

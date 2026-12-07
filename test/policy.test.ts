import { describe, expect, it } from "vitest";
import { agentTier, canWriteTopic } from "../src/agent/policy";
import { isSubset } from "../src/agent/verify";

describe("agent policy", () => {
  it("derives the tier from the environment and caps prod at read", () => {
    expect(agentTier({})).toBe("read");
    expect(agentTier({ environment: "local" })).toBe("sandbox");
    expect(agentTier({ environment: "dev" })).toBe("sandbox");
    expect(agentTier({ environment: "stage" })).toBe("read");
    expect(agentTier({ environment: "prod", agentAccess: "sandbox" })).toBe("read");
    expect(agentTier({ environment: "prod", agentAccess: "off" })).toBe("off");
    expect(agentTier({ environment: "stage", agentAccess: "sandbox" })).toBe("sandbox");
    expect(agentTier({ environment: "local", agentAccess: "read" })).toBe("read");
  });

  it("limits sandbox writes to prefixed topics outside local", () => {
    expect(canWriteTopic({ environment: "local" }, "orders", ["agent."])).toBe(true);
    expect(canWriteTopic({ environment: "dev" }, "orders", ["agent."])).toBe(false);
    expect(canWriteTopic({ environment: "dev" }, "agent.orders", ["agent."])).toBe(true);
    expect(canWriteTopic({ environment: "dev" }, "orders", [""])).toBe(false);
  });

  it("matches JSON subsets", () => {
    expect(isSubset({ a: 1, b: { c: 2, d: 3 } }, { b: { c: 2 } })).toBe(true);
    expect(isSubset({ a: 1 }, { a: 2 })).toBe(false);
    expect(isSubset([1, 2, 3], [1, 2])).toBe(true);
    expect(isSubset("x", { a: 1 })).toBe(false);
  });
});

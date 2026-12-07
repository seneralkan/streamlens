import { defineConfig } from "vitest/config";
import path from "node:path";

/**
 * Root test config for the `src/` integration (e2e) suite. Runs in Node and
 * aliases the `vscode` module to a lightweight stub so the Kafka/serialization
 * service layer can be exercised outside the extension host. These tests talk
 * to the docker-compose Kafka + Schema Registry stack.
 */
export default defineConfig({
  resolve: {
    alias: {
      vscode: path.resolve(__dirname, "src/cli/vscode-stub.ts"),
    },
  },
  test: {
    include: ["test/**/*.e2e.test.ts", "test/**/*.test.ts"],
    environment: "node",
    // Each test file uses unique topic/group/subject names, so files can run
    // in parallel workers; this overlaps the unavoidable ~5s KafkaJS
    // setOffsets long-poll with the other suites' work.
    fileParallelism: true,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});

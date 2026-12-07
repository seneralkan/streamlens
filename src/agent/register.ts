import * as vscode from "vscode";
import type { ConnectionStore } from "../connections/connectionStore";
import type { ClusterManager } from "../kafka/clusterManager";
import type { SchemaRegistryController } from "../schemaRegistryController";
import { startAgentBridge } from "./mcpServer";

/** Cursor / Grok Build expose their own MCP registration instead of vscode.lm. */
interface CursorMcp {
  registerServer(config: { name: string; server: { command: string; args: string[]; env: Record<string, string> } }): void;
  unregisterServer(name: string): void;
}

/**
 * Starts the agent bridge and registers the StreamLens MCP server with the
 * host editor. Feature-detected so older VS Code versions and forks without
 * MCP support simply skip it.
 */
export async function registerAgentServer(
  context: vscode.ExtensionContext,
  store: ConnectionStore,
  manager: ClusterManager,
  schemas: SchemaRegistryController
): Promise<void> {
  const config = () => vscode.workspace.getConfiguration("streamlens.agent");
  if (!config().get<boolean>("enabled", true)) {
    return;
  }
  const out = vscode.window.createOutputChannel("StreamLens Agent");
  const version = String(context.extension.packageJSON.version);
  const bridge = await startAgentBridge(
    {
      clusters: () => store.list(),
      manager,
      schemas,
      redactKeys: () => config().get<string[]>("redactKeys", []),
      sandboxPrefixes: () => config().get<string[]>("sandboxPrefixes", []),
    },
    (line) => out.appendLine(`${new Date().toISOString()} ${line}`),
    version
  );
  context.subscriptions.push(out, { dispose: () => bridge.close() });

  const command = process.execPath;
  const args = [vscode.Uri.joinPath(context.extensionUri, "dist", "mcp.js").fsPath];
  const env = {
    ELECTRON_RUN_AS_NODE: "1",
    STREAMLENS_MCP_SOCKET: bridge.socketPath,
    STREAMLENS_MCP_TOKEN: bridge.token,
  };

  if (typeof vscode.lm?.registerMcpServerDefinitionProvider === "function") {
    context.subscriptions.push(
      vscode.lm.registerMcpServerDefinitionProvider("streamlens.mcp", {
        provideMcpServerDefinitions: () => [
          new vscode.McpStdioServerDefinition("StreamLens", command, args, env, version),
        ],
      })
    );
  }
  const cursor = (vscode as unknown as { cursor?: { mcp?: CursorMcp } }).cursor?.mcp;
  if (typeof cursor?.registerServer === "function") {
    cursor.registerServer({ name: "streamlens", server: { command, args, env } });
    context.subscriptions.push({ dispose: () => cursor.unregisterServer("streamlens") });
  }
}

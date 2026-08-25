import * as vscode from "vscode";
import type {
  ClusterConnection,
  ClusterSecrets,
} from "../../shared/connection";

const CONNECTIONS_KEY = "streamlens.connections";
const secretKey = (id: string) => `streamlens.secrets.${id}`;

/**
 * Persists cluster connections. Non-secret metadata is stored in global state;
 * secret material is stored in {@link vscode.SecretStorage} and never written
 * to state or logs.
 */
export class ConnectionStore {
  private readonly _onDidChange = new vscode.EventEmitter<void>();
  readonly onDidChange = this._onDidChange.event;

  constructor(private readonly context: vscode.ExtensionContext) {}

  list(): ClusterConnection[] {
    return this.context.globalState.get<ClusterConnection[]>(
      CONNECTIONS_KEY,
      []
    );
  }

  get(id: string): ClusterConnection | undefined {
    return this.list().find((c) => c.id === id);
  }

  async upsert(
    connection: ClusterConnection,
    secrets?: ClusterSecrets
  ): Promise<void> {
    const connections = this.list().filter((c) => c.id !== connection.id);
    connections.push(connection);
    await this.context.globalState.update(CONNECTIONS_KEY, connections);
    if (secrets) {
      await this.context.secrets.store(
        secretKey(connection.id),
        JSON.stringify(secrets)
      );
    }
    this._onDidChange.fire();
  }

  async remove(id: string): Promise<void> {
    const connections = this.list().filter((c) => c.id !== id);
    await this.context.globalState.update(CONNECTIONS_KEY, connections);
    await this.context.secrets.delete(secretKey(id));
    this._onDidChange.fire();
  }

  async getSecrets(id: string): Promise<ClusterSecrets | undefined> {
    const raw = await this.context.secrets.get(secretKey(id));
    if (!raw || raw === "undefined") {
      return undefined;
    }

    try {
      return JSON.parse(raw) as ClusterSecrets;
    } catch {
      await this.context.secrets.delete(secretKey(id));
      return undefined;
    }
  }
}

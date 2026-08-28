import type * as vscode from "vscode";
import type { ProducerPreset } from "../../shared/message";

const STORAGE_KEY = "streamlens.producerPresets";

/**
 * Persists producer "event" presets in the extension's global state so a
 * developer can save a message and replay it later. Presets are scoped per
 * cluster + topic.
 */
export class ProducerPresetStore {
  constructor(private readonly memento: vscode.Memento) {}

  private all(): Record<string, ProducerPreset[]> {
    return this.memento.get<Record<string, ProducerPreset[]>>(STORAGE_KEY, {});
  }

  private key(clusterId: string, topic: string): string {
    return `${clusterId}\u0000${topic}`;
  }

  /** Returns the presets saved for a cluster + topic (newest first). */
  list(clusterId: string, topic: string): ProducerPreset[] {
    return this.all()[this.key(clusterId, topic)] ?? [];
  }

  /**
   * Saves (or replaces by id) a preset and returns the updated list. A preset
   * with an existing id overwrites; otherwise it is prepended.
   */
  async save(
    clusterId: string,
    topic: string,
    preset: ProducerPreset
  ): Promise<ProducerPreset[]> {
    const store = this.all();
    const k = this.key(clusterId, topic);
    const existing = store[k] ?? [];
    const without = existing.filter((p) => p.id !== preset.id);
    const next = [preset, ...without];
    store[k] = next;
    await this.memento.update(STORAGE_KEY, store);
    return next;
  }

  /** Deletes a preset by id and returns the updated list. */
  async delete(
    clusterId: string,
    topic: string,
    id: string
  ): Promise<ProducerPreset[]> {
    const store = this.all();
    const k = this.key(clusterId, topic);
    const next = (store[k] ?? []).filter((p) => p.id !== id);
    store[k] = next;
    await this.memento.update(STORAGE_KEY, store);
    return next;
  }
}

import { l10n } from "vscode";
import type {
  SchemaType,
  SchemaVersionInfo,
  SubjectDetail,
  SubjectSummary,
  CompatibilityResult,
} from "../../shared/schema";

/** Raw shape returned by the registry for a schema version. */
interface RawSchema {
  subject: string;
  version: number;
  id: number;
  schemaType?: string;
  schema: string;
  references?: { name: string; subject: string; version: number }[];
}

const ACCEPT = "application/vnd.schemaregistry.v1+json";
const DEFAULT_TIMEOUT_MS = 8000;

function normalizeType(raw: string | undefined): SchemaType {
  const t = (raw ?? "AVRO").toUpperCase();
  return t === "PROTOBUF" || t === "JSON" ? (t as SchemaType) : "AVRO";
}

function toVersionInfo(raw: RawSchema): SchemaVersionInfo {
  return {
    subject: raw.subject,
    version: raw.version,
    id: raw.id,
    schemaType: normalizeType(raw.schemaType),
    schema: raw.schema,
    references: raw.references ?? [],
  };
}

/**
 * Minimal Confluent Schema Registry HTTP client using the global `fetch`.
 * Supports optional Basic auth and caches schemas by id for the session.
 */
export class SchemaRegistryClient {
  private readonly baseUrl: string;
  private readonly authHeader?: string;
  private readonly idCache = new Map<number, SchemaVersionInfo>();

  constructor(baseUrl: string, basicAuth?: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    if (basicAuth && basicAuth.includes(":")) {
      this.authHeader =
        "Basic " + Buffer.from(basicAuth, "utf8").toString("base64");
    }
  }

  private async get<T>(path: string): Promise<T> {
    return this.request<T>("GET", path);
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
    try {
      const headers: Record<string, string> = { Accept: ACCEPT };
      if (this.authHeader) {
        headers.Authorization = this.authHeader;
      }
      if (body !== undefined) {
        headers["Content-Type"] = ACCEPT;
      }
      const res = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(
          l10n.t(
            "Schema Registry {0}: {1} {2}",
            path,
            String(res.status),
            text.slice(0, 200)
          )
        );
      }
      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error(l10n.t("Schema Registry request timed out: {0}", path), {
          cause: err,
        });
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Lists all registered subjects. */
  async listSubjects(): Promise<string[]> {
    return this.get<string[]>("/subjects");
  }

  /** Lists the version numbers registered under a subject. */
  async listVersions(subject: string): Promise<number[]> {
    return this.get<number[]>(
      `/subjects/${encodeURIComponent(subject)}/versions`
    );
  }

  /** Fetches a specific version (or "latest") of a subject. */
  async getVersion(
    subject: string,
    version: number | "latest" = "latest"
  ): Promise<SchemaVersionInfo> {
    const raw = await this.get<RawSchema>(
      `/subjects/${encodeURIComponent(subject)}/versions/${version}`
    );
    const info = toVersionInfo(raw);
    this.idCache.set(info.id, info);
    return info;
  }

  /** Fetches a schema by its global id (cached). */
  async getById(id: number): Promise<SchemaVersionInfo | undefined> {
    const cached = this.idCache.get(id);
    if (cached) {
      return cached;
    }
    try {
      const raw = await this.get<RawSchema>(`/schemas/ids/${id}`);
      // /schemas/ids/{id} omits subject/version; keep what we have.
      const info: SchemaVersionInfo = {
        subject: raw.subject ?? "",
        version: raw.version ?? 0,
        id,
        schemaType: normalizeType(raw.schemaType),
        schema: raw.schema,
        references: raw.references ?? [],
      };
      this.idCache.set(id, info);
      return info;
    } catch {
      return undefined;
    }
  }

  /** Returns the effective compatibility level for a subject (or global). */
  async getCompatibility(subject?: string): Promise<string | undefined> {
    const path = subject
      ? `/config/${encodeURIComponent(subject)}`
      : "/config";
    try {
      const res = await this.get<{ compatibilityLevel?: string }>(path);
      return res.compatibilityLevel;
    } catch {
      // Subject-level config may be unset (404) — fall back to global.
      if (subject) {
        return this.getCompatibility();
      }
      return undefined;
    }
  }

  /** Full detail for a subject: versions + latest schema + compatibility. */
  async subjectDetail(subject: string): Promise<SubjectDetail> {
    const [versions, current, compatibility] = await Promise.all([
      this.listVersions(subject),
      this.getVersion(subject, "latest"),
      this.getCompatibility(subject),
    ]);
    return { subject, versions, current, compatibility };
  }

  /** Lightweight summaries for all subjects (latest version + type). */
  async listSubjectSummaries(): Promise<SubjectSummary[]> {
    const subjects = await this.listSubjects();
    const summaries = await Promise.all(
      subjects.map(async (subject) => {
        try {
          const current = await this.getVersion(subject, "latest");
          return {
            subject,
            latestVersion: current.version,
            schemaType: current.schemaType,
          } satisfies SubjectSummary;
        } catch {
          return {
            subject,
            latestVersion: 0,
            schemaType: "AVRO" as SchemaType,
          } satisfies SubjectSummary;
        }
      })
    );
    return summaries.sort((a, b) => a.subject.localeCompare(b.subject));
  }

  /**
   * Returns the latest schema for a subject, or undefined if the subject does
   * not exist (404). Other errors propagate.
   */
  async tryLatest(subject: string): Promise<SchemaVersionInfo | undefined> {
    try {
      return await this.getVersion(subject, "latest");
    } catch (err) {
      if (err instanceof Error && /:\s*404\b/.test(err.message)) {
        return undefined;
      }
      throw err;
    }
  }

  /** Checks whether a schema is compatible with a subject's latest version. */
  async checkCompatibility(
    subject: string,
    schema: string,
    schemaType: SchemaType
  ): Promise<CompatibilityResult> {
    const res = await this.request<{
      is_compatible?: boolean;
      messages?: string[];
    }>(
      "POST",
      `/compatibility/subjects/${encodeURIComponent(subject)}/versions/latest?verbose=true`,
      { schema, schemaType }
    );
    return { compatible: res.is_compatible ?? false, messages: res.messages };
  }

  /** Registers a new schema version under a subject, returning its global id. */
  async registerSchema(
    subject: string,
    schema: string,
    schemaType: SchemaType
  ): Promise<number> {
    const res = await this.request<{ id: number }>(
      "POST",
      `/subjects/${encodeURIComponent(subject)}/versions`,
      { schema, schemaType }
    );
    // A new version may change the latest schema — clear the id cache.
    this.idCache.clear();
    return res.id;
  }

  /** Sets the compatibility level for a subject (persisted in the registry). */
  async setCompatibility(subject: string, level: string): Promise<void> {
    await this.request<{ compatibility?: string }>(
      "PUT",
      `/config/${encodeURIComponent(subject)}`,
      { compatibility: level }
    );
  }

  /**
   * Deletes a subject and all its versions. Soft delete by default; pass
   * permanent to also remove the underlying schema so the subject can be
   * re-registered cleanly. Returns the deleted version numbers.
   */
  async deleteSubject(subject: string, permanent = false): Promise<number[]> {
    const path = `/subjects/${encodeURIComponent(subject)}`;
    const versions = await this.request<number[]>("DELETE", path);
    if (permanent) {
      await this.request<number[]>("DELETE", `${path}?permanent=true`);
    }
    this.idCache.clear();
    return versions;
  }
}

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  CompatibilityCheckResult,
  SchemaRegisterResult,
  SchemaType,
  SchemaValidationResult,
  SubjectDetail,
  SubjectSummary,
} from "../../../shared/schema";
import {
  COMPATIBILITY_LEVELS,
  SCHEMA_TYPE_LABEL,
} from "../../../shared/schema";
import { vscode } from "../vscode";
import { useT } from "../i18n";
import { Button, MetaChip, TextInput, TypeBadge } from "./ui";

const SCHEMA_TYPES: SchemaType[] = ["AVRO", "JSON", "PROTOBUF"];

/** A starter template so a new schema has a valid, editable skeleton. */
const TEMPLATES: Record<SchemaType, string> = {
  AVRO: JSON.stringify(
    {
      type: "record",
      name: "MyRecord",
      namespace: "com.example",
      fields: [{ name: "id", type: "string" }],
    },
    null,
    2
  ),
  JSON: JSON.stringify(
    {
      $schema: "http://json-schema.org/draft-07/schema#",
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
    null,
    2
  ),
  PROTOBUF:
    'syntax = "proto3";\npackage com.example;\n\nmessage MyMessage {\n  string id = 1;\n}\n',
};

/** Extracts the topic name from a `<topic>-value`/`<topic>-key` subject. */
function topicOfSubject(subject: string, field: "value" | "key"): string {
  const suffix = `-${field}`;
  return subject.endsWith(suffix) ? subject.slice(0, -suffix.length) : "";
}

/** Pretty-prints Avro/JSON schema text; leaves Protobuf as-is. */
function formatSchema(schema: string, type: string): string {
  if (type === "PROTOBUF") {
    return schema;
  }
  try {
    return JSON.stringify(JSON.parse(schema), null, 2);
  } catch {
    return schema;
  }
}

interface EditorState {
  mode: "create" | "edit";
  subject: string;
  schemaType: SchemaType;
  text: string;
  level: string;
}

export default function SchemaRegistryView({
  clusterId,
  subjects,
  error,
  detail,
  create,
  editSubject,
  topics,
  validation,
  compatibility,
  registerResult,
}: {
  clusterId: string;
  subjects?: SubjectSummary[];
  error?: string;
  detail?: SubjectDetail;
  create?: boolean;
  editSubject?: string;
  topics?: string[];
  validation?: SchemaValidationResult;
  compatibility?: CompatibilityCheckResult;
  registerResult?: SchemaRegisterResult;
}) {
  const t = useT();
  const [filter, setFilter] = useState("");
  const [editor, setEditor] = useState<EditorState | null>(null);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = subjects ?? [];
    if (q === "") {
      return list;
    }
    return list.filter((s) => s.subject.toLowerCase().includes(q));
  }, [subjects, filter]);

  const openCreate = () =>
    setEditor({
      mode: "create",
      subject: "",
      schemaType: "AVRO",
      text: TEMPLATES.AVRO,
      level: "",
    });

  const openEdit = (d: SubjectDetail) =>
    setEditor({
      mode: "edit",
      subject: d.subject,
      schemaType: d.current.schemaType,
      text: formatSchema(d.current.schema, d.current.schemaType),
      level: d.compatibility ?? "",
    });

  // Open a blank editor when arriving via the tree's "New Schema" action.
  const createHandledRef = useRef(false);
  useEffect(() => {
    if (create && !createHandledRef.current) {
      createHandledRef.current = true;
      openCreate();
    }
  }, [create]);

  // Open the edit editor once the requested subject's detail has loaded.
  const editReqRef = useRef<string | undefined>();
  useEffect(() => {
    if (
      editSubject &&
      detail?.subject === editSubject &&
      editReqRef.current !== editSubject
    ) {
      editReqRef.current = editSubject;
      openEdit(detail);
    }
  }, [editSubject, detail]);

  const openSubject = (subject: string) => {
    setEditor(null);
    vscode.postMessage({
      command: "requestSubjectDetail",
      payload: { clusterId, subject },
    });
  };

  // Ensure the topic list is available for the "associate with topic" picker.
  useEffect(() => {
    vscode.postMessage({
      command: "requestClusterTopics",
      payload: { clusterId },
    });
  }, [clusterId]);

  const selectVersion = (subject: string, version: number) =>
    vscode.postMessage({
      command: "requestSubjectVersion",
      payload: { clusterId, subject, version },
    });

  return (
    <div className="flex flex-col gap-5 max-w-5xl">
      <header className="relative overflow-hidden rounded-xl border border-vscode-border-strong bg-vscode-surface-raised p-5">
        <span
          className="absolute left-0 top-0 h-full w-1.5"
          style={{ backgroundColor: "var(--vscode-charts-purple)" }}
        />
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <span
              className="shrink-0 w-11 h-11 rounded-lg flex items-center justify-center text-lg"
              style={{
                backgroundColor: "var(--vscode-badge-background)",
                color: "var(--vscode-badge-foreground)",
              }}
              aria-hidden="true"
            >
              🧬
            </span>
            <div>
              <h1 className="text-xl font-semibold m-0">{t("schema.title")}</h1>
              <p className="text-vscode-desc text-xs m-0 mt-1">
                {t("schema.subjects")}: {subjects?.length ?? 0}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                vscode.postMessage({
                  command: "requestSubjects",
                  payload: { clusterId },
                });
                if (detail) {
                  vscode.postMessage({
                    command: "requestSubjectDetail",
                    payload: { clusterId, subject: detail.subject },
                  });
                }
              }}
            >
              {t("common.refresh")}
            </Button>
            <Button onClick={openCreate}>+ {t("schema.new")}</Button>
          </div>
        </div>
      </header>

      {error && (
        <div
          className="text-sm rounded-md px-3 py-2 border flex items-start gap-2"
          style={{
            borderColor: "var(--vscode-errorForeground)",
            color: "var(--vscode-errorForeground)",
          }}
        >
          <span aria-hidden="true">⚠</span>
          <span className="break-words">
            {t("schema.loadError", { error })}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-4">
        {/* Subjects list */}
        <section className="rounded-xl border border-vscode-border-strong bg-vscode-surface-raised overflow-hidden self-start">
          <div className="px-3 py-2 border-b border-vscode-border-subtle">
            <TextInput
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={t("schema.searchSubjects")}
              className="w-full font-mono"
            />
          </div>
          {filtered.length === 0 ? (
            <p className="text-vscode-desc text-sm m-0 px-4 py-6 text-center">
              {t("schema.noSubjects")}
            </p>
          ) : (
            <ul className="m-0 p-0 list-none max-h-[70vh] overflow-y-auto">
              {filtered.map((s) => {
                const active = !editor && detail?.subject === s.subject;
                return (
                  <li key={s.subject}>
                    <button
                      onClick={() => openSubject(s.subject)}
                      className={`w-full text-left px-4 py-2 flex items-center justify-between gap-2 border-t border-vscode-border-subtle transition-colors ${
                        active
                          ? "bg-vscode-surface-hover"
                          : "hover:bg-vscode-surface-hover"
                      }`}
                    >
                      <span className="font-mono text-xs break-all min-w-0">
                        {s.subject}
                      </span>
                      <span className="text-[10px] text-vscode-desc shrink-0">
                        v{s.latestVersion}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Right pane: editor when active, else the selected subject detail. */}
        <section className="rounded-xl border border-vscode-border-strong bg-vscode-surface-raised overflow-hidden min-w-0">
          {editor ? (
            <SchemaEditor
              clusterId={clusterId}
              editor={editor}
              onChange={setEditor}
              onClose={() => setEditor(null)}
              topics={topics}
              validation={validation}
              compatibility={compatibility}
              registerResult={registerResult}
            />
          ) : !detail ? (
            <p className="text-vscode-desc text-sm m-0 px-4 py-10 text-center">
              {t("schema.loading")}
            </p>
          ) : (
            <SubjectDetailPane
              detail={detail}
              onSelectVersion={(v) => selectVersion(detail.subject, v)}
              onEdit={() => openEdit(detail)}
            />
          )}
        </section>
      </div>
    </div>
  );
}

function SubjectDetailPane({
  detail,
  onSelectVersion,
  onEdit,
}: {
  detail: SubjectDetail;
  onSelectVersion: (version: number) => void;
  onEdit: () => void;
}) {
  const t = useT();
  const { current } = detail;
  return (
    <div className="flex flex-col">
      <div className="px-4 py-3 border-b border-vscode-border-subtle flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold m-0 font-mono break-all">
            {detail.subject}
          </h2>
          <div className="mt-2 flex items-center gap-2 flex-wrap">
            <TypeBadge>{SCHEMA_TYPE_LABEL[current.schemaType]}</TypeBadge>
            <MetaChip label={t("schema.id")} value={current.id} />
            <MetaChip
              label={t("schema.version")}
              value={`v${current.version}`}
            />
            {detail.compatibility && (
              <MetaChip
                label={t("schema.compatibility")}
                value={detail.compatibility}
              />
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {detail.versions.length > 1 && (
            <label className="flex items-center gap-2 text-xs text-vscode-desc">
              {t("schema.version")}
              <select
                value={current.version}
                onChange={(e) => onSelectVersion(Number(e.target.value))}
                className="bg-vscode-input-bg text-vscode-input-fg border border-vscode-input-border rounded px-2 py-1 text-sm outline-none focus:border-vscode-focus-ring"
              >
                {detail.versions.map((v) => (
                  <option key={v} value={v}>
                    v{v}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Button variant="secondary" onClick={onEdit}>
            ✎ {t("schema.editNewVersion")}
          </Button>
        </div>
      </div>

      {current.references.length > 0 && (
        <div className="px-4 py-2 border-b border-vscode-border-subtle text-xs font-mono flex flex-col gap-1">
          <span className="text-vscode-desc uppercase tracking-wide text-[10px]">
            {t("schema.references")}
          </span>
          {current.references.map((r, i) => (
            <div key={i} className="break-all">
              <span className="text-vscode-fg font-semibold">{r.name}</span>
              <span className="text-vscode-desc">
                {" "}
                {"->"} {r.subject} v{r.version}
              </span>
            </div>
          ))}
        </div>
      )}

      <pre className="text-xs font-mono bg-vscode-surface m-0 p-4 whitespace-pre-wrap break-all overflow-auto max-h-[60vh]">
        {formatSchema(current.schema, current.schemaType)}
      </pre>
    </div>
  );
}

function SchemaEditor({
  clusterId,
  editor,
  onChange,
  onClose,
  topics,
  validation,
  compatibility,
  registerResult,
}: {
  clusterId: string;
  editor: EditorState;
  onChange: (next: EditorState) => void;
  onClose: () => void;
  topics?: string[];
  validation?: SchemaValidationResult;
  compatibility?: CompatibilityCheckResult;
  registerResult?: SchemaRegisterResult;
}) {
  const t = useT();
  // Show host results only after an action in this editor; clear them on edit.
  const [showResults, setShowResults] = useState(false);
  // Topic association (create mode): builds the subject via TopicNameStrategy.
  const [topicField, setTopicField] = useState<"value" | "key">("value");

  useEffect(() => {
    setShowResults(true);
  }, [validation, compatibility, registerResult]);

  const patch = (p: Partial<EditorState>) => {
    setShowResults(false);
    onChange({ ...editor, ...p });
  };

  const canSubmit = editor.subject.trim() !== "" && editor.text.trim() !== "";

  const validate = () =>
    vscode.postMessage({
      command: "validateSchema",
      payload: { schemaType: editor.schemaType, schema: editor.text },
    });

  const checkCompatibility = () =>
    vscode.postMessage({
      command: "checkCompatibility",
      payload: {
        clusterId,
        subject: editor.subject.trim(),
        schemaType: editor.schemaType,
        schema: editor.text,
        level: editor.level || undefined,
      },
    });

  const register = () =>
    vscode.postMessage({
      command: "registerSchema",
      payload: {
        clusterId,
        subject: editor.subject.trim(),
        schemaType: editor.schemaType,
        schema: editor.text,
      },
    });

  return (
    <div className="flex flex-col">
      <div className="px-4 py-3 border-b border-vscode-border-subtle flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold m-0">
          {editor.mode === "create"
            ? t("schema.editorCreate")
            : t("schema.editorEdit", { subject: editor.subject })}
        </h2>
        <button
          onClick={onClose}
          aria-label={t("common.close")}
          title={t("common.close")}
          className="text-vscode-desc hover:text-vscode-fg p-0.5 rounded leading-none"
        >
          ✕
        </button>
      </div>

      <div className="p-4 flex flex-col gap-3">
        {editor.mode === "create" && (
          <div className="rounded-md border border-vscode-border-subtle bg-vscode-surface p-3 flex flex-col gap-2">
            <span className="text-xs font-medium text-vscode-fg">
              {t("schema.associateTopic")}
            </span>
            <div className="flex items-end gap-3 flex-wrap">
              <label className="flex flex-col gap-1 min-w-[200px]">
                <span className="text-[11px] text-vscode-desc">
                  {t("schema.topic")}
                </span>
                <select
                  value={topics?.includes(topicOfSubject(editor.subject, topicField)) ? topicOfSubject(editor.subject, topicField) : ""}
                  onChange={(e) => {
                    const topic = e.target.value;
                    if (topic) {
                      patch({ subject: `${topic}-${topicField}` });
                    }
                  }}
                  className="bg-vscode-input-bg text-vscode-input-fg border border-vscode-input-border rounded px-3 py-1.5 text-sm outline-none focus:border-vscode-focus-ring"
                >
                  <option value="">{t("schema.selectTopic")}</option>
                  {(topics ?? []).map((tp) => (
                    <option key={tp} value={tp}>
                      {tp}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex rounded overflow-hidden border border-vscode-border self-end">
                {(["value", "key"] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => {
                      setTopicField(f);
                      const topic = topicOfSubject(editor.subject, topicField);
                      if (topic) {
                        patch({ subject: `${topic}-${f}` });
                      }
                    }}
                    className={`px-3 py-1.5 text-xs ${
                      topicField === f
                        ? "bg-vscode-btn-bg text-vscode-btn-fg"
                        : "text-vscode-fg"
                    }`}
                  >
                    {f === "value" ? t("schema.fieldValue") : t("schema.fieldKey")}
                  </button>
                ))}
              </div>
            </div>
            <span className="text-[11px] text-vscode-desc">
              {t("schema.associateHint")}
            </span>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-vscode-fg">
              {t("schema.subjectName")}
            </span>
            <TextInput
              value={editor.subject}
              onChange={(e) => patch({ subject: e.target.value })}
              placeholder={t("schema.subjectPlaceholder")}
              disabled={editor.mode === "edit"}
              className="w-full font-mono disabled:opacity-60"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-vscode-fg">
              {t("schema.type")}
            </span>
            <select
              value={editor.schemaType}
              onChange={(e) => {
                const nextType = e.target.value as SchemaType;
                // On create, swap the template when the type changes and the
                // editor still holds the previous (unedited) template.
                const isTemplate = SCHEMA_TYPES.some(
                  (ty) => TEMPLATES[ty] === editor.text
                );
                patch({
                  schemaType: nextType,
                  text:
                    editor.mode === "create" &&
                    (editor.text.trim() === "" || isTemplate)
                      ? TEMPLATES[nextType]
                      : editor.text,
                });
              }}
              disabled={editor.mode === "edit"}
              className="bg-vscode-input-bg text-vscode-input-fg border border-vscode-input-border rounded px-3 py-1.5 text-sm outline-none focus:border-vscode-focus-ring disabled:opacity-60"
            >
              {SCHEMA_TYPES.map((ty) => (
                <option key={ty} value={ty}>
                  {SCHEMA_TYPE_LABEL[ty]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-vscode-fg">
            {t("schema.schemaText")}
          </span>
          <textarea
            value={editor.text}
            onChange={(e) => patch({ text: e.target.value })}
            spellCheck={false}
            className="bg-vscode-input-bg text-vscode-input-fg border border-vscode-input-border rounded px-3 py-2 text-xs font-mono resize-y min-h-[280px] outline-none focus:border-vscode-focus-ring"
          />
        </label>

        <div className="flex items-end gap-3 flex-wrap">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-vscode-fg">
              {t("schema.compatibilityLevel")}
            </span>
            <select
              value={editor.level}
              onChange={(e) => patch({ level: e.target.value })}
              className="bg-vscode-input-bg text-vscode-input-fg border border-vscode-input-border rounded px-3 py-1.5 text-sm outline-none focus:border-vscode-focus-ring"
            >
              <option value="">{t("schema.levelDefault")}</option>
              {COMPATIBILITY_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant="secondary"
              onClick={validate}
              disabled={!editor.text.trim()}
            >
              {t("schema.validate")}
            </Button>
            <Button
              variant="secondary"
              onClick={checkCompatibility}
              disabled={!canSubmit}
            >
              {t("schema.checkCompatibility")}
            </Button>
            <Button onClick={register} disabled={!canSubmit}>
              {t("schema.register")}
            </Button>
          </div>
        </div>

        {showResults && validation && (
          <ResultBanner
            ok={validation.valid}
            title={validation.valid ? t("schema.valid") : t("schema.invalid")}
            messages={validation.error ? [validation.error] : undefined}
          />
        )}
        {showResults && compatibility && (
          <ResultBanner
            ok={compatibility.compatible}
            title={
              compatibility.compatible
                ? t("schema.compatible", {
                    level: compatibility.level || t("schema.levelConfigured"),
                  })
                : t("schema.incompatible", {
                    level: compatibility.level || t("schema.levelConfigured"),
                  })
            }
            messages={compatibility.messages}
          />
        )}
        {showResults && registerResult && (
          <ResultBanner
            ok={registerResult.ok}
            title={
              registerResult.ok
                ? t("schema.registered", { id: registerResult.id ?? 0 })
                : t("schema.registerFailed")
            }
            messages={registerResult.error ? [registerResult.error] : undefined}
          />
        )}
      </div>
    </div>
  );
}

function ResultBanner({
  ok,
  title,
  messages,
}: {
  ok: boolean;
  title: string;
  messages?: string[];
}) {
  const color = ok
    ? "var(--vscode-charts-green, var(--vscode-terminal-ansiGreen))"
    : "var(--vscode-errorForeground)";
  return (
    <div
      role="status"
      className="rounded-md border px-3 py-2 flex items-start gap-2"
      style={{ borderColor: color }}
    >
      <span aria-hidden="true" style={{ color }} className="mt-0.5">
        {ok ? "✔" : "✕"}
      </span>
      <div className="min-w-0 flex flex-col gap-1">
        <span className="text-xs font-semibold" style={{ color }}>
          {title}
        </span>
        {messages?.map((m, i) => (
          <span
            key={i}
            className="text-xs text-vscode-fg font-mono break-words whitespace-pre-wrap"
          >
            {m}
          </span>
        ))}
      </div>
    </div>
  );
}

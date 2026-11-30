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
import {
  Button,
  CodeBlock,
  EmptyState,
  Field,
  IconButton,
  Loading,
  Notice,
  PageHeader,
  Sash,
  SearchInput,
  Segmented,
  Select,
  Tag,
  TextArea,
  TextInput,
  useSplit,
} from "./ui";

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
  const split = useSplit({ initial: 280, min: 200, max: 520, axis: "x" });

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

  const refresh = () => {
    vscode.postMessage({ command: "requestSubjects", payload: { clusterId } });
    if (detail) {
      vscode.postMessage({
        command: "requestSubjectDetail",
        payload: { clusterId, subject: detail.subject },
      });
    }
  };

  return (
    <div className="h-full flex flex-col min-h-0">
      <PageHeader
        icon="symbol-structure"
        kind={t("schema.title")}
        title={t("schema.subjectsCount", { count: subjects?.length ?? 0 })}
        actions={
          <>
            <IconButton icon="refresh" label={t("common.refresh")} onClick={refresh} />
            <Button icon="add" onClick={openCreate}>
              {t("schema.new")}
            </Button>
          </>
        }
      />

      {error && (
        <div className="px-5 pb-3">
          <Notice tone="error">{t("schema.loadError", { error })}</Notice>
        </div>
      )}

      <div className="flex flex-1 min-h-0 border-t border-vscode-border">
        {/* Subjects list */}
        <aside
          style={{ width: split.size }}
          className="shrink-0 flex flex-col min-h-0"
        >
          <div className="p-2">
            <SearchInput
              value={filter}
              onChange={setFilter}
              placeholder={t("schema.searchSubjects")}
              mono
            />
          </div>
          {filtered.length === 0 ? (
            <EmptyState icon="symbol-structure">{t("schema.noSubjects")}</EmptyState>
          ) : (
            <ul className="m-0 p-0 list-none flex-1 min-h-0 overflow-y-auto" role="listbox">
              {filtered.map((s) => {
                const active = !editor && detail?.subject === s.subject;
                return (
                  <li key={s.subject} role="option" aria-selected={active}>
                    <button
                      type="button"
                      onClick={() => openSubject(s.subject)}
                      className="sl-list-item"
                      data-active={active}
                    >
                      <span className="sl-mono truncate flex-1 min-w-0" title={s.subject}>
                        {s.subject}
                      </span>
                      <span className="text-[11px] opacity-70 shrink-0">
                        {SCHEMA_TYPE_LABEL[s.schemaType]} · v{s.latestVersion}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
        <Sash {...split.sashProps} />

        {/* Right pane: editor when active, else the selected subject detail. */}
        <main className="flex-1 min-w-0 min-h-0 overflow-y-auto">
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
            subjects && subjects.length > 0 ? (
              <EmptyState icon="json">{t("schema.selectSubject")}</EmptyState>
            ) : (
              <Loading label={t("schema.loading")} />
            )
          ) : (
            <SubjectDetailPane
              detail={detail}
              onSelectVersion={(v) => selectVersion(detail.subject, v)}
              onEdit={() => openEdit(detail)}
            />
          )}
        </main>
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
    <div className="flex flex-col gap-4 p-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0 flex flex-col gap-1.5">
          <h2 className="sl-title sl-mono m-0" title={detail.subject}>
            {detail.subject}
          </h2>
          <div className="flex items-center gap-2 flex-wrap text-xs text-vscode-desc">
            <Tag>{SCHEMA_TYPE_LABEL[current.schemaType]}</Tag>
            <span>
              {t("schema.id")} {current.id}
            </span>
            {detail.compatibility && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {t("schema.compatibility")}: {detail.compatibility}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Select
            value={current.version}
            onChange={(e) => onSelectVersion(Number(e.target.value))}
            aria-label={t("schema.version")}
            disabled={detail.versions.length < 2}
          >
            {detail.versions.map((v) => (
              <option key={v} value={v}>
                v{v}
              </option>
            ))}
          </Select>
          <Button variant="secondary" icon="edit" onClick={onEdit}>
            {t("schema.editNewVersion")}
          </Button>
        </div>
      </div>

      {current.references.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="sl-label">{t("schema.references")}</span>
          {current.references.map((r, i) => (
            <div key={i} className="sl-mono break-all">
              <span className="font-semibold">{r.name}</span>
              <span className="text-vscode-desc">
                {" "}
                → {r.subject} v{r.version}
              </span>
            </div>
          ))}
        </div>
      )}

      <CodeBlock
        title={t("schema.schema")}
        text={formatSchema(current.schema, current.schemaType)}
      />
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
    <div className="flex flex-col gap-4 p-5 max-w-[960px]">
      <div className="flex items-center justify-between gap-3">
        <h2 className="sl-title m-0">
          {editor.mode === "create"
            ? t("schema.editorCreate")
            : t("schema.editorEdit", { subject: editor.subject })}
        </h2>
        <IconButton icon="close" label={t("common.close")} onClick={onClose} />
      </div>

      {editor.mode === "create" && (
        <div className="flex flex-col gap-2">
          <span className="sl-field-label">{t("schema.associateTopic")}</span>
          <span className="sl-field-hint">{t("schema.associateHint")}</span>
          <div className="flex items-center gap-2 flex-wrap">
            <Select
              aria-label={t("schema.topic")}
              value={
                topics?.includes(topicOfSubject(editor.subject, topicField))
                  ? topicOfSubject(editor.subject, topicField)
                  : ""
              }
              onChange={(e) => {
                const topic = e.target.value;
                if (topic) {
                  patch({ subject: `${topic}-${topicField}` });
                }
              }}
              className="min-w-[220px] sl-mono"
            >
              <option value="">{t("schema.selectTopic")}</option>
              {(topics ?? []).map((tp) => (
                <option key={tp} value={tp}>
                  {tp}
                </option>
              ))}
            </Select>
            <Segmented<"value" | "key">
              label={t("schema.topic")}
              value={topicField}
              onChange={(f) => {
                setTopicField(f);
                const topic = topicOfSubject(editor.subject, topicField);
                if (topic) {
                  patch({ subject: `${topic}-${f}` });
                }
              }}
              options={[
                { value: "value", label: t("schema.fieldValue") },
                { value: "key", label: t("schema.fieldKey") },
              ]}
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-[1fr_200px] gap-4">
        <Field label={t("schema.subjectName")}>
          <TextInput
            value={editor.subject}
            onChange={(e) => patch({ subject: e.target.value })}
            placeholder={t("schema.subjectPlaceholder")}
            disabled={editor.mode === "edit"}
            className="sl-mono"
          />
        </Field>
        <Field label={t("schema.type")}>
          <Select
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
          >
            {SCHEMA_TYPES.map((ty) => (
              <option key={ty} value={ty}>
                {SCHEMA_TYPE_LABEL[ty]}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <Field label={t("schema.schemaText")}>
        <TextArea
          value={editor.text}
          onChange={(e) => patch({ text: e.target.value })}
          className="min-h-[320px]"
        />
      </Field>

      <Field label={t("schema.compatibilityLevel")} className="max-w-[260px]">
        <Select
          value={editor.level}
          onChange={(e) => patch({ level: e.target.value })}
        >
          <option value="">{t("schema.levelDefault")}</option>
          {COMPATIBILITY_LEVELS.map((lvl) => (
            <option key={lvl} value={lvl}>
              {lvl}
            </option>
          ))}
        </Select>
      </Field>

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

      <div className="flex items-center gap-2 flex-wrap pt-3 border-t border-vscode-border-subtle">
        <Button onClick={register} disabled={!canSubmit}>
          {t("schema.register")}
        </Button>
        <Button
          variant="secondary"
          onClick={checkCompatibility}
          disabled={!canSubmit}
        >
          {t("schema.checkCompatibility")}
        </Button>
        <Button
          variant="secondary"
          onClick={validate}
          disabled={!editor.text.trim()}
        >
          {t("schema.validate")}
        </Button>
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
  return (
    <Notice tone={ok ? "success" : "error"} title={title}>
      {messages && messages.length > 0 && (
        <span className="sl-mono">{messages.join("\n")}</span>
      )}
    </Notice>
  );
}

"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  FORM_FIELD_TYPES,
  FormFieldDefinition,
  FormFieldType,
} from "@/lib/forms/schema";

interface TemplateVersionItem {
  id: string;
  versionNumber: number;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  fields: FormFieldDefinition[];
  publishedAt: string | null;
}

interface TemplateItem {
  id: string;
  manufacturerId: string;
  name: string;
  description: string | null;
  versions: TemplateVersionItem[];
}

export function FormBuilderWorkspace({
  manufacturers,
}: {
  manufacturers: Array<{ id: string; name: string; code: string }>;
}) {
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [manufacturerId, setManufacturerId] = useState(
    manufacturers[0]?.id ?? ""
  );
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [fields, setFields] = useState<FormFieldDefinition[]>([
    {
      key: "fullName",
      label: "Student Full Name",
      type: "text",
      required: true,
      manufacturerLocked: true,
      visible: true,
      order: 0,
      exportMapping: "STUDENT_NAME",
    },
    {
      key: "studentPhoto",
      label: "ID Card Photo",
      type: "image",
      required: true,
      manufacturerLocked: true,
      visible: true,
      order: 1,
      exportMapping: "PHOTO",
    },
  ]);

  const [newKey, setNewKey] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [newType, setNewType] = useState<FormFieldType>("text");
  const [newRequired, setNewRequired] = useState(false);
  const [newLocked, setNewLocked] = useState(false);
  const [newOptions, setNewOptions] = useState("");
  const [editingDraft, setEditingDraft] = useState<{
    templateId: string;
    versionId: string;
    label: string;
  } | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadTemplates = useCallback(async () => {
    const res = await fetch("/api/forms/templates");
    if (res.ok) {
      const data = await res.json();
      setTemplates(data.templates ?? []);
    }
  }, []);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  function addField() {
    if (!newKey.trim() || !newLabel.trim()) return;
    const opts =
      newType === "dropdown" || newType === "radio"
        ? newOptions
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
    setFields((prev) => [
      ...prev,
      {
        key: newKey.trim(),
        label: newLabel.trim(),
        type: newType,
        required: newRequired,
        manufacturerLocked: newLocked,
        visible: true,
        order: prev.length,
        options: opts,
      },
    ]);
    setNewKey("");
    setNewLabel("");
    setNewOptions("");
    setNewRequired(false);
    setNewLocked(false);
  }

  async function handleCreateTemplate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch("/api/forms/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        manufacturerId,
        name,
        description: description || null,
        fields,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Failed to create template");
      return;
    }
    setName("");
    setDescription("");
    setNotice(`Created template "${data.template.name}" (v1 DRAFT)`);
    await loadTemplates();
  }

  async function handleSaveDraftFields() {
    if (!editingDraft) return;
    setError(null);
    setNotice(null);
    const res = await fetch(
      `/api/forms/templates/${editingDraft.templateId}/versions`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          versionId: editingDraft.versionId,
          fields: fields.map((f, idx) => ({ ...f, order: idx })),
        }),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Failed to update draft fields");
      return;
    }
    setNotice(`Saved draft fields for ${editingDraft.label}`);
    setEditingDraft(null);
    await loadTemplates();
  }

  async function handlePublish(templateId: string, versionId: string) {
    setError(null);
    setNotice(null);
    const res = await fetch(
      `/api/forms/templates/${templateId}/versions/${versionId}/publish`,
      { method: "POST" }
    );
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Publish failed");
      return;
    }
    setNotice(`Published immutable version v${data.version.versionNumber}`);
    await loadTemplates();
  }

  async function handleCreateNewVersion(templateId: string) {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/forms/templates/${templateId}/versions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Failed to create new version");
      return;
    }
    setNotice(`Created draft v${data.version.versionNumber}`);
    await loadTemplates();
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <Link
          href="/admin"
          className="text-xs font-medium text-slate-500 hover:text-slate-900"
        >
          &larr; Back to Admin Dashboard
        </Link>
        <h1 className="mt-1 text-lg font-semibold text-slate-900">
          Master Form Templates &amp; Versioning
        </h1>
      </header>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          Create Master Form Template
        </h2>
        <form onSubmit={handleCreateTemplate} className="mt-4 space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            <select
              value={manufacturerId}
              onChange={(e) => setManufacturerId(e.target.value)}
              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
            >
              {manufacturers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              placeholder="Template Name (e.g. Standard ID Card)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
            />
            <input
              type="text"
              placeholder="Optional description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
            />
          </div>

          <div className="rounded-lg border border-slate-200 p-3">
            <h3 className="text-xs font-semibold uppercase text-slate-500">
              Fields ({fields.length})
            </h3>
            <ul className="mt-2 divide-y divide-slate-100 text-xs">
              {fields.map((f, idx) => (
                <li key={f.key} className="flex items-center justify-between py-1.5">
                  <div>
                    <span className="font-mono font-medium">{f.key}</span> ·{" "}
                    <span>{f.label}</span> ({f.type})
                    {f.required && (
                      <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5">
                        Required
                      </span>
                    )}
                    {f.manufacturerLocked && (
                      <span className="ml-1 rounded bg-amber-50 px-1.5 py-0.5 text-amber-700">
                        Locked
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setFields((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-red-600 hover:underline"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>

            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              <input
                type="text"
                placeholder="fieldKey"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                className="w-28 rounded border border-slate-300 px-2 py-1 text-xs"
              />
              <input
                type="text"
                placeholder="Field Label"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                className="w-36 rounded border border-slate-300 px-2 py-1 text-xs"
              />
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as FormFieldType)}
                className="rounded border border-slate-300 px-2 py-1 text-xs"
              >
                {FORM_FIELD_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              {(newType === "dropdown" || newType === "radio") && (
                <input
                  type="text"
                  placeholder="Options (comma-separated)"
                  value={newOptions}
                  onChange={(e) => setNewOptions(e.target.value)}
                  className="w-44 rounded border border-slate-300 px-2 py-1 text-xs"
                />
              )}
              <label className="flex items-center gap-1 text-xs">
                <input
                  type="checkbox"
                  checked={newRequired}
                  onChange={(e) => setNewRequired(e.target.checked)}
                />
                Required
              </label>
              <label className="flex items-center gap-1 text-xs">
                <input
                  type="checkbox"
                  checked={newLocked}
                  onChange={(e) => setNewLocked(e.target.checked)}
                />
                Mfg Locked
              </label>
              <button
                type="button"
                onClick={addField}
                className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-50"
              >
                + Add Field
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {editingDraft ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleSaveDraftFields()}
                  className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
                >
                  Save Draft Changes ({editingDraft.label})
                </button>
                <button
                  type="button"
                  onClick={() => setEditingDraft(null)}
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel Draft Edit
                </button>
              </>
            ) : (
              <button
                type="submit"
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
              >
                Create Template (Draft v1)
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          Existing Templates ({templates.length})
        </h2>
        <div className="mt-3 space-y-4">
          {templates.map((t) => (
            <div key={t.id} className="rounded-lg border border-slate-200 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-semibold text-slate-900">{t.name}</h3>
                  {t.description && (
                    <p className="text-xs text-slate-500">{t.description}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleCreateNewVersion(t.id)}
                  className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-50"
                >
                  + New Draft Version
                </button>
              </div>
              <ul className="mt-3 divide-y divide-slate-100 text-xs">
                {t.versions.map((v) => (
                  <li
                    key={v.id}
                    className="flex items-center justify-between py-2"
                  >
                    <div>
                      <span className="font-mono font-semibold">
                        v{v.versionNumber}
                      </span>{" "}
                      <span
                        className={`ml-2 rounded px-1.5 py-0.5 font-medium ${
                          v.status === "PUBLISHED"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {v.status}
                      </span>
                      <span className="ml-2 text-slate-500">
                        ({v.fields.length} fields)
                      </span>
                    </div>
                    {v.status === "DRAFT" && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setFields(v.fields);
                            setEditingDraft({
                              templateId: t.id,
                              versionId: v.id,
                              label: `${t.name} v${v.versionNumber}`,
                            });
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                          className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Edit Draft Fields
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePublish(t.id, v.id)}
                          className="rounded bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                        >
                          Publish Immutable Version
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}


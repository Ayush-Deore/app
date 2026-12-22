"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { FormFieldDefinition } from "@/lib/forms/schema";

interface MediaSummary {
  id: string;
  fieldKey: string;
  mimeType: string;
  sizeBytes: number;
  originalName: string;
}

interface SubmissionItem {
  id: string;
  status: string;
  currentRevisionNumber: number;
  createdAt: string;
  student: { id: string; fullName: string; admissionNumber: string | null } | null;
  link: { id: string; label: string; linkType: string };
  templateVersion: {
    versionNumber: number;
    template: { name: string };
  };
  assignmentVersion: {
    versionNumber: number;
    effectiveFields: FormFieldDefinition[];
    assignment: { name: string };
  };
  revisions: Array<{
    id: string;
    revisionNumber: number;
    answers: Record<string, unknown>;
    createdAt: string;
    mediaAssets: MediaSummary[];
  }>;
}

export function SubmissionsInboxWorkspace({
  institution,
}: {
  institution: { id: string; name: string; code: string };
}) {
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSubmissions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/institutions/${institution.id}/submissions`
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to load submissions");
        return;
      }
      const list = (data.submissions ?? []) as SubmissionItem[];
      setSubmissions(list);
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0].id);
      }
    } catch {
      setError("Network error while loading submissions");
    } finally {
      setLoading(false);
    }
  }, [institution.id, selectedId]);

  useEffect(() => {
    void loadSubmissions();
  }, [loadSubmissions]);

  const selected = submissions.find((s) => s.id === selectedId) ?? null;
  const latestRevision = selected?.revisions[0] ?? null;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <Link
            href="/admin"
            className="text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            &larr; Back to Admin Dashboard
          </Link>
          <h1 className="mt-1 text-lg font-semibold text-slate-900">
            {institution.name} ({institution.code}) — Submitted Form Data
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void loadSubmissions()}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Refresh
        </button>
      </header>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Loading submissions...</p>
      ) : submissions.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
          No form submissions recorded yet. Share a link from{" "}
          <Link
            href={`/admin/institutions/${institution.id}/links`}
            className="font-medium text-slate-900 underline"
          >
            Links &amp; QR
          </Link>{" "}
          to start collecting responses.
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-5">
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:col-span-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Submissions ({submissions.length})
            </h2>
            <ul className="mt-3 divide-y divide-slate-100">
              {submissions.map((sub) => {
                const isActive = sub.id === selected?.id;
                const rev = sub.revisions[0];
                const displayName =
                  sub.student?.fullName ??
                  String(rev?.answers?.fullName ?? "Unlinked Submission");

                return (
                  <li key={sub.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(sub.id)}
                      className={`w-full rounded px-2 py-2.5 text-left text-sm transition ${
                        isActive ? "bg-slate-100" : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-slate-900">
                          {displayName}
                        </span>
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                          {sub.status}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {sub.link.linkType} · rev {sub.currentRevisionNumber} ·{" "}
                        {sub.templateVersion.template.name} v
                        {sub.templateVersion.versionNumber}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:col-span-3">
            {selected && latestRevision ? (
              <div className="space-y-4">
                <div className="border-b border-slate-100 pb-3">
                  <h2 className="text-base font-semibold text-slate-900">
                    {selected.student?.fullName ??
                      String(
                        latestRevision.answers?.fullName ?? "Submission Detail"
                      )}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Ref: <span className="font-mono">{selected.id}</span> ·{" "}
                    {selected.assignmentVersion.assignment.name} (Assignment v
                    {selected.assignmentVersion.versionNumber} / Template v
                    {selected.templateVersion.versionNumber}) · Link:{" "}
                    {selected.link.label}
                  </p>
                </div>

                <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
                  {selected.assignmentVersion.effectiveFields.map((field) => {
                    const value = latestRevision.answers[field.key];
                    const media =
                      field.type === "image"
                        ? latestRevision.mediaAssets.find(
                            (m) => m.fieldKey === field.key || m.id === value
                          )
                        : null;

                    return (
                      <div
                        key={field.key}
                        className="flex items-start justify-between gap-4 p-3"
                      >
                        <dt className="text-xs font-medium text-slate-500">
                          {field.label}
                        </dt>
                        <dd className="text-right text-slate-900">
                          {field.type === "image" ? (
                            media ? (
                              <div className="flex flex-col items-end gap-1">
                                <img
                                  src={`/api/institutions/${institution.id}/media/${media.id}`}
                                  alt={field.label}
                                  className="h-28 w-24 rounded border border-slate-200 object-cover"
                                />
                                <span className="text-[11px] text-slate-500">
                                  {(media.sizeBytes / 1024).toFixed(0)} KB ·{" "}
                                  {media.mimeType}
                                </span>
                              </div>
                            ) : (
                              "—"
                            )
                          ) : field.type === "checkbox" ? (
                            value === true ? "Yes" : "No"
                          ) : (
                            String(value ?? "—")
                          )}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            ) : (
              <p className="text-sm text-slate-500">
                Select a submission to inspect its stored answers and photos.
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}


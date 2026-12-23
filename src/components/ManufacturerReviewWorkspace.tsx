"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { FormFieldDefinition } from "@/lib/forms/schema";

interface QueueSubmission {
  id: string;
  status: string;
  currentRevisionNumber: number;
  institution: {
    id: string;
    name: string;
    code: string;
    client: { name: string };
  };
  student: {
    id: string;
    fullName: string;
    admissionNumber: string | null;
  } | null;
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
    mediaAssets: Array<{
      id: string;
      fieldKey: string;
      mimeType: string;
      sizeBytes: number;
    }>;
  }>;
  approvalEvents: Array<{
    id: string;
    stage: string;
    decision: string;
    comments: string | null;
  }>;
}

export function ManufacturerReviewWorkspace() {
  const [statusFilter, setStatusFilter] = useState("MANUFACTURER_REVIEW");
  const [items, setItems] = useState<QueueSubmission[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [comments, setComments] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/manufacturer/review-queue?status=${encodeURIComponent(statusFilter)}`
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to load review queue");
        return;
      }
      const list = (data.submissions ?? []) as QueueSubmission[];
      setItems(list);
      if (list.length > 0 && !list.some((x) => x.id === selectedId)) {
        setSelectedId(list[0].id);
      } else if (list.length === 0) {
        setSelectedId(null);
      }
    } catch {
      setError("Network error while loading review queue");
    } finally {
      setLoading(false);
    }
  }, [selectedId, statusFilter]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const selected = items.find((x) => x.id === selectedId) ?? null;
  const latestRev = selected?.revisions[0] ?? null;

  async function handleDecision(
    decision: "APPROVE" | "REQUEST_CORRECTION" | "REJECT"
  ) {
    if (!selected) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch(
        `/api/manufacturer/submissions/${selected.id}/review`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision,
            comments: comments.trim() || null,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Action failed");
        return;
      }
      setComments("");
      setNotice(
        decision === "REQUEST_CORRECTION"
          ? "Returned submission to SCHOOL_REVIEW (school may forward to parent)."
          : `Submission updated to ${data.submission.status}.`
      );
      await loadQueue();
    } catch {
      setError("Network error while updating submission");
    } finally {
      setBusy(false);
    }
  }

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
            Manufacturer Final Review Queue
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
          >
            <option value="MANUFACTURER_REVIEW">Pending Review</option>
            <option value="MANUFACTURER_APPROVED">Approved (Ready for Batch)</option>
            <option value="PRODUCTION_LOCKED">Production Locked</option>
            <option value="SCHOOL_REVIEW">Returned to School</option>
            <option value="REJECTED">Rejected</option>
          </select>
          <button
            type="button"
            onClick={() => void loadQueue()}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Refresh
          </button>
        </div>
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

      {loading ? (
        <p className="text-sm text-slate-500">Loading queue...</p>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
          No submissions in {statusFilter}.
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-5">
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:col-span-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Queue ({items.length})
            </h2>
            <ul className="mt-3 divide-y divide-slate-100">
              {items.map((sub) => (
                <li key={sub.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(sub.id);
                      setComments("");
                    }}
                    className={`w-full rounded px-2 py-2.5 text-left text-sm transition ${
                      sub.id === selected?.id ? "bg-slate-100" : "hover:bg-slate-50"
                    }`}
                  >
                    <p className="font-medium text-slate-900">
                      {sub.student?.fullName ??
                        String(sub.revisions[0]?.answers?.fullName ?? "Unlinked")}
                    </p>
                    <p className="text-xs text-slate-500">
                      {sub.institution.name} · rev {sub.currentRevisionNumber}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:col-span-3">
            {selected && latestRev ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      {selected.student?.fullName ??
                        String(latestRev.answers?.fullName ?? "Submission")}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {selected.institution.client.name} / {selected.institution.name} ·
                      Template {selected.templateVersion.template.name} v
                      {selected.templateVersion.versionNumber} · rev{" "}
                      {latestRev.revisionNumber}
                    </p>
                  </div>
                  <Link
                    href={`/admin/institutions/${selected.institution.id}/batches`}
                    className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Open Batches &rarr;
                  </Link>
                </div>

                <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
                  {selected.assignmentVersion.effectiveFields.map((field) => {
                    const value = latestRev.answers[field.key];
                    const media =
                      field.type === "image"
                        ? latestRev.mediaAssets.find(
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
                              <img
                                src={`/api/institutions/${selected.institution.id}/media/${media.id}`}
                                alt={field.label}
                                className="h-24 w-20 rounded border border-slate-200 object-cover"
                              />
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

                {selected.status === "MANUFACTURER_REVIEW" && (
                  <div className="space-y-3 rounded-lg border border-slate-200 p-4">
                    <h3 className="text-xs font-semibold uppercase text-slate-600">
                      Final Manufacturer Decision
                    </h3>
                    <textarea
                      rows={2}
                      placeholder="Comments (required when returning to school)..."
                      value={comments}
                      onChange={(e) => setComments(e.target.value)}
                      className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDecision("APPROVE")}
                        className="rounded bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        Approve for Production Batch
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDecision("REQUEST_CORRECTION")}
                        className="rounded border border-amber-600 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-50 disabled:opacity-50"
                      >
                        Return to School
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDecision("REJECT")}
                        className="rounded border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                )}

                {selected.approvalEvents.length > 0 && (
                  <div className="border-t border-slate-100 pt-3">
                    <h3 className="text-xs font-semibold uppercase text-slate-500">
                      Approval History
                    </h3>
                    <ul className="mt-2 space-y-1 text-xs text-slate-600">
                      {selected.approvalEvents.map((ev) => (
                        <li key={ev.id}>
                          <span className="font-medium text-slate-800">
                            {ev.stage} · {ev.decision}
                          </span>
                          {ev.comments ? ` — "${ev.comments}"` : ""}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm text-slate-500">Select a submission.</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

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

interface ApprovalEventItem {
  id: string;
  stage: string;
  decision: string;
  comments: string | null;
  flaggedFields: string[];
  createdAt: string;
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
  approvalEvents: ApprovalEventItem[];
}

export function SubmissionsInboxWorkspace({
  institution,
  canManufacturerApprove = false,
}: {
  institution: { id: string; name: string; code: string };
  canManufacturerApprove?: boolean;
}) {
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedRevisionNum, setSelectedRevisionNum] = useState<number | null>(
    null
  );
  const [comments, setComments] = useState("");
  const [flaggedFields, setFlaggedFields] = useState<string[]>([]);
  const [correctionLink, setCorrectionLink] = useState<{
    submitUrl: string;
    qrSvg: string;
    expiresAt: string;
  } | null>(null);
  const [newStudentName, setNewStudentName] = useState("");
  const [newStudentAdm, setNewStudentAdm] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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
        setSelectedRevisionNum(list[0].revisions[0]?.revisionNumber ?? null);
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
  const activeRevision =
    selected?.revisions.find((r) => r.revisionNumber === selectedRevisionNum) ??
    selected?.revisions[0] ??
    null;

  async function handleReview(
    decision: "START_REVIEW" | "REQUEST_CORRECTION" | "APPROVE" | "REJECT"
  ) {
    if (!selected) return;
    setError(null);
    setNotice(null);
    setCorrectionLink(null);
    setBusy(true);
    try {
      const res = await fetch(
        `/api/institutions/${institution.id}/submissions/${selected.id}/review`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision,
            comments: comments.trim() || null,
            flaggedFields,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Review action failed");
        return;
      }
      if (data.correctionLink) {
        setCorrectionLink(data.correctionLink);
        setNotice(
          "Correction requested. Share the one-time resubmission link with the parent."
        );
      } else {
        setNotice(`Submission updated to ${data.submission.status}.`);
      }
      setComments("");
      setFlaggedFields([]);
      await loadSubmissions();
    } catch {
      setError("Network error during review action");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateAndLinkStudent() {
    if (!selected || !newStudentName.trim()) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch(
        `/api/institutions/${institution.id}/submissions/${selected.id}/link-student`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "CREATE_NEW",
            fullName: newStudentName.trim(),
            admissionNumber: newStudentAdm.trim() || null,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to link student");
        return;
      }
      setNotice("Created canonical student and linked submission.");
      setNewStudentName("");
      setNewStudentAdm("");
      await loadSubmissions();
    } catch {
      setError("Network error while linking student");
    } finally {
      setBusy(false);
    }
  }

  async function handleManufacturerReview(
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
            flaggedFields,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Manufacturer review action failed");
        return;
      }
      setNotice(
        decision === "REQUEST_CORRECTION"
          ? "Returned submission to SCHOOL_REVIEW."
          : `Submission updated to ${data.submission.status}.`
      );
      setComments("");
      setFlaggedFields([]);
      await loadSubmissions();
    } catch {
      setError("Network error during manufacturer review");
    } finally {
      setBusy(false);
    }
  }

  function toggleFlagged(fieldKey: string) {
    setFlaggedFields((prev) =>
      prev.includes(fieldKey)
        ? prev.filter((k) => k !== fieldKey)
        : [...prev, fieldKey]
    );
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
            {institution.name} ({institution.code}) — Submissions &amp; School Review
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
      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-700">
          {notice}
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
                      onClick={() => {
                        setSelectedId(sub.id);
                        setSelectedRevisionNum(
                          sub.revisions[0]?.revisionNumber ?? null
                        );
                        setCorrectionLink(null);
                        setFlaggedFields([]);
                        setComments("");
                      }}
                      className={`w-full rounded px-2 py-2.5 text-left text-sm transition ${isActive ? "bg-slate-100" : "hover:bg-slate-50"
                        }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-slate-900">
                          {displayName}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                          {sub.status}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {sub.link.linkType} · rev {sub.currentRevisionNumber}
                        {!sub.student ? " · UNLINKED" : ""}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:col-span-3">
            {selected && activeRevision ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      {selected.student?.fullName ??
                        String(
                          activeRevision.answers?.fullName ?? "Submission Detail"
                        )}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Ref: <span className="font-mono">{selected.id}</span> ·{" "}
                      Status: <strong>{selected.status}</strong> · Template v
                      {selected.templateVersion.versionNumber}
                    </p>
                  </div>
                  <select
                    value={activeRevision.revisionNumber}
                    onChange={(e) =>
                      setSelectedRevisionNum(Number(e.target.value))
                    }
                    className="rounded border border-slate-300 px-2 py-1 text-xs"
                  >
                    {selected.revisions.map((r) => (
                      <option key={r.id} value={r.revisionNumber}>
                        Revision #{r.revisionNumber}
                      </option>
                    ))}
                  </select>
                </div>

                {!selected.student && (
                  <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs">
                    <p className="font-semibold text-amber-900">
                      Unlinked Group Submission — Associate with Canonical Student
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        placeholder="Canonical Full Name"
                        value={newStudentName}
                        onChange={(e) => setNewStudentName(e.target.value)}
                        className="rounded border border-amber-300 bg-white px-2 py-1"
                      />
                      <input
                        type="text"
                        placeholder="Admission No (optional)"
                        value={newStudentAdm}
                        onChange={(e) => setNewStudentAdm(e.target.value)}
                        className="w-36 rounded border border-amber-300 bg-white px-2 py-1"
                      />
                      <button
                        type="button"
                        disabled={busy || !newStudentName.trim()}
                        onClick={() => void handleCreateAndLinkStudent()}
                        className="rounded bg-amber-700 px-2.5 py-1 font-medium text-white hover:bg-amber-800 disabled:opacity-50"
                      >
                        Create &amp; Link
                      </button>
                    </div>
                  </div>
                )}

                <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
                  {selected.assignmentVersion.effectiveFields.map((field) => {
                    const value = activeRevision.answers[field.key];
                    const media =
                      field.type === "image"
                        ? activeRevision.mediaAssets.find(
                          (m) => m.fieldKey === field.key || m.id === value
                        )
                        : null;
                    const isFlagged = flaggedFields.includes(field.key);

                    return (
                      <div
                        key={field.key}
                        className="flex items-start justify-between gap-4 p-3"
                      >
                        <dt className="flex items-center gap-2 text-xs font-medium text-slate-600">
                          <input
                            type="checkbox"
                            checked={isFlagged}
                            onChange={() => toggleFlagged(field.key)}
                            title="Flag field for correction"
                          />
                          <span>{field.label}</span>
                        </dt>
                        <dd className="text-right text-slate-900">
                          {field.type === "image" ? (
                            media ? (
                              <img
                                src={`/api/institutions/${institution.id}/media/${media.id}`}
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

                {(selected.status === "SUBMITTED" ||
                  selected.status === "SCHOOL_REVIEW") && (
                    <div className="space-y-3 rounded-lg border border-slate-200 p-4">
                      <h3 className="text-xs font-semibold uppercase text-slate-600">
                        School Review Actions
                      </h3>
                      <textarea
                        rows={2}
                        placeholder="Review comments / correction reason (required when requesting correction)..."
                        value={comments}
                        onChange={(e) => setComments(e.target.value)}
                        className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                      />
                      <div className="flex flex-wrap gap-2">
                        {selected.status === "SUBMITTED" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReview("START_REVIEW")}
                            className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Start Review
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReview("REQUEST_CORRECTION")}
                          className="rounded border border-amber-600 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-50"
                        >
                          Request Correction (Send Link)
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReview("APPROVE")}
                          className="rounded bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                        >
                          Approve for Manufacturer Review
                        </button>
                      </div>
                    </div>
                  )}

                {selected.status === "MANUFACTURER_REVIEW" &&
                  canManufacturerApprove && (
                    <div className="space-y-3 rounded-lg border border-indigo-200 bg-indigo-50/40 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold uppercase text-indigo-900">
                          Manufacturer Final Approval
                        </h3>
                        <Link
                          href="/admin/manufacturer/review"
                          className="text-xs font-medium text-indigo-700 underline"
                        >
                          Open Global Queue &rarr;
                        </Link>
                      </div>
                      <textarea
                        rows={2}
                        placeholder="Manufacturer comments (required when returning to school)..."
                        value={comments}
                        onChange={(e) => setComments(e.target.value)}
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleManufacturerReview("APPROVE")
                          }
                          className="rounded bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                        >
                          Approve for Production Batch
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleManufacturerReview("REQUEST_CORRECTION")
                          }
                          className="rounded border border-amber-600 bg-white px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-50 disabled:opacity-50"
                        >
                          Return to School
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleManufacturerReview("REJECT")
                          }
                          className="rounded border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  )}

                {selected.status === "MANUFACTURER_APPROVED" && (
                  <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                    <span>
                      Approved for production. Ready to lock into a batch and
                      export.
                    </span>
                    <Link
                      href={`/admin/institutions/${institution.id}/batches`}
                      className="rounded bg-emerald-700 px-3 py-1.5 font-medium text-white hover:bg-emerald-800"
                    >
                      Open Batches &amp; Exports &rarr;
                    </Link>
                  </div>
                )}

                {correctionLink && (
                  <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs">
                    <p className="font-semibold text-emerald-900">
                      One-Time Correction Link (share with parent)
                    </p>
                    <input
                      type="text"
                      readOnly
                      value={correctionLink.submitUrl}
                      className="w-full rounded border border-emerald-300 bg-white px-2 py-1 font-mono"
                    />
                  </div>
                )}

                {selected.approvalEvents.length > 0 && (
                  <div className="border-t border-slate-100 pt-3">
                    <h3 className="text-xs font-semibold uppercase text-slate-500">
                      Approval History
                    </h3>
                    <ul className="mt-2 space-y-1.5 text-xs text-slate-600">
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
              <p className="text-sm text-slate-500">
                Select a submission to inspect and review.
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

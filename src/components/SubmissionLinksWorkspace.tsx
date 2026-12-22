"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";

interface LinkItem {
  id: string;
  linkType: "INDIVIDUAL" | "GROUP";
  label: string;
  status: "ACTIVE" | "REVOKED" | "EXPIRED" | "EXHAUSTED";
  expiresAt: string;
  revokedAt: string | null;
  maxSubmissions: number;
  submissionCount: number;
  createdAt: string;
  student?: { fullName: string; admissionNumber: string | null } | null;
  assignmentVersion: {
    versionNumber: number;
    assignment: { name: string };
    templateVersion: {
      versionNumber: number;
      template: { name: string };
    };
  };
}

interface CreatedLinkPreview {
  label: string;
  submitUrl: string;
  qrSvg: string;
}

export function SubmissionLinksWorkspace({
  institution,
  assignmentVersions,
  students,
}: {
  institution: { id: string; name: string; code: string };
  assignmentVersions: Array<{ id: string; label: string }>;
  students: Array<{ id: string; fullName: string; admissionNumber: string | null }>;
}) {
  const [links, setLinks] = useState<LinkItem[]>([]);
  const [linkType, setLinkType] = useState<"GROUP" | "INDIVIDUAL">("GROUP");
  const [assignmentVersionId, setAssignmentVersionId] = useState(
    assignmentVersions[0]?.id ?? ""
  );
  const [studentId, setStudentId] = useState(students[0]?.id ?? "");
  const [label, setLabel] = useState("Class Registration Link");
  const [expiresInDays, setExpiresInDays] = useState(30);
  const [maxSubmissions, setMaxSubmissions] = useState(500);
  const [createdPreview, setCreatedPreview] =
    useState<CreatedLinkPreview | null>(null);
  const [contactFile, setContactFile] = useState<File | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkSummary, setBulkSummary] = useState<{
    createdCount: number;
    invalidCount: number;
    linksCsv: string;
    mode: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadLinks = useCallback(async () => {
    const res = await fetch(
      `/api/institutions/${institution.id}/submission-links`
    );
    if (res.ok) {
      const data = await res.json();
      setLinks(data.links ?? []);
    }
  }, [institution.id]);

  useEffect(() => {
    void loadLinks();
  }, [loadLinks]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setCreatedPreview(null);
    setBusy(true);
    try {
      const res = await fetch(
        `/api/institutions/${institution.id}/submission-links`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            assignmentVersionId,
            linkType,
            studentId: linkType === "INDIVIDUAL" ? studentId : null,
            label,
            expiresInDays,
            maxSubmissions: linkType === "INDIVIDUAL" ? 1 : maxSubmissions,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to create link");
        return;
      }
      setCreatedPreview({
        label: data.link.label,
        submitUrl: data.submitUrl,
        qrSvg: data.qrSvg,
      });
      setNotice("Link generated. Save or share it now — the raw token is only shown once.");
      await loadLinks();
    } catch {
      setError("Network error while creating link");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke(linkId: string) {
    setError(null);
    setNotice(null);
    const res = await fetch(
      `/api/institutions/${institution.id}/submission-links/${linkId}/revoke`,
      { method: "POST" }
    );
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Failed to revoke link");
      return;
    }
    setNotice("Submission link revoked.");
    await loadLinks();
  }

  function downloadLinksCsv(csv: string, prefix: string) {
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${prefix}-unique-links.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleBulkContactCsv(e: FormEvent) {
    e.preventDefault();
    if (!contactFile || !assignmentVersionId) return;
    setError(null);
    setNotice(null);
    setBulkSummary(null);
    setBulkBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", contactFile);
      fd.append("assignmentVersionId", assignmentVersionId);
      fd.append("expiresInDays", String(expiresInDays));
      const res = await fetch(
        `/api/institutions/${institution.id}/submission-links/bulk`,
        { method: "POST", body: fd }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Bulk contact link generation failed");
        return;
      }
      setBulkSummary({
        createdCount: data.createdCount,
        invalidCount: data.invalidRows?.length ?? 0,
        linksCsv: data.linksCsv,
        mode: "CONTACT_CSV",
      });
      setNotice(
        `Generated ${data.createdCount} unique individual links from contact list. Download the CSV now — raw tokens are only shown once.`
      );
      await loadLinks();
    } catch {
      setError("Network error during bulk generation");
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleBulkFromRoster() {
    if (!assignmentVersionId) return;
    setError(null);
    setNotice(null);
    setBulkSummary(null);
    setBulkBusy(true);
    try {
      const res = await fetch(
        `/api/institutions/${institution.id}/submission-links/bulk`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            assignmentVersionId,
            expiresInDays,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Bulk roster link generation failed");
        return;
      }
      setBulkSummary({
        createdCount: data.createdCount,
        invalidCount: 0,
        linksCsv: data.linksCsv,
        mode: "EXISTING_ROSTER",
      });
      setNotice(
        data.createdCount > 0
          ? `Generated ${data.createdCount} unique links for roster students without an active link.`
          : "All current roster students already have an active link for this form version."
      );
      await loadLinks();
    } catch {
      setError("Network error during bulk roster generation");
    } finally {
      setBulkBusy(false);
    }
  }

  function downloadQrSvg(svg: string, fileLabel: string) {
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileLabel.replace(/[^a-zA-Z0-9_-]/g, "_")}-qr.svg`;
    a.click();
    URL.revokeObjectURL(url);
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
          {institution.name} ({institution.code}) — Submission Links &amp; QR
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
          Create Submission Link
        </h2>
        <form onSubmit={handleCreate} className="mt-3 space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Link Type
              </label>
              <select
                value={linkType}
                onChange={(e) => {
                  const next = e.target.value as "GROUP" | "INDIVIDUAL";
                  setLinkType(next);
                  setMaxSubmissions(next === "INDIVIDUAL" ? 1 : 500);
                }}
                className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
              >
                <option value="GROUP">Group Link (New Student Registration)</option>
                <option value="INDIVIDUAL">Individual Student Link (Prefilled)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">
                Assigned Form Version
              </label>
              <select
                required
                value={assignmentVersionId}
                onChange={(e) => setAssignmentVersionId(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
              >
                {assignmentVersions.length === 0 && (
                  <option value="">No active form assignments yet</option>
                )}
                {assignmentVersions.map((av) => (
                  <option key={av.id} value={av.id}>
                    {av.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {linkType === "INDIVIDUAL" && (
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Student
              </label>
              <select
                required
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
              >
                {students.length === 0 && (
                  <option value="">No students imported yet</option>
                )}
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName}
                    {s.admissionNumber ? ` (${s.admissionNumber})` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Label
              </label>
              <input
                type="text"
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Expires In (days)
              </label>
              <input
                type="number"
                min={1}
                max={365}
                value={expiresInDays}
                onChange={(e) => setExpiresInDays(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Max Submissions
              </label>
              <input
                type="number"
                min={1}
                max={5000}
                disabled={linkType === "INDIVIDUAL"}
                value={linkType === "INDIVIDUAL" ? 1 : maxSubmissions}
                onChange={(e) => setMaxSubmissions(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm disabled:bg-slate-50"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || !assignmentVersionId || (linkType === "INDIVIDUAL" && !studentId)}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {busy ? "Generating..." : "Generate Link & QR Code"}
          </button>
        </form>

        {createdPreview && (
          <div className="mt-5 flex flex-wrap items-start gap-6 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
            <div
              className="rounded bg-white p-2 shadow-sm"
              dangerouslySetInnerHTML={{ __html: createdPreview.qrSvg }}
            />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-xs font-semibold uppercase text-emerald-800">
                One-Time Share Link ({createdPreview.label})
              </p>
              <input
                type="text"
                readOnly
                value={createdPreview.submitUrl}
                className="w-full rounded border border-emerald-300 bg-white px-2.5 py-1.5 font-mono text-xs"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void navigator.clipboard.writeText(createdPreview.submitUrl)
                  }
                  className="rounded bg-emerald-700 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                >
                  Copy URL
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadQrSvg(createdPreview.qrSvg, createdPreview.label)
                  }
                  className="rounded border border-emerald-700 px-3 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                >
                  Download QR SVG
                </button>
                <a
                  href={createdPreview.submitUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Open Portal &rarr;
                </a>
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Bulk Unique Links (Two Intake Modes)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Uses the selected Assigned Form Version and Expiry above. Raw URLs
              are returned once as a downloadable CSV.
            </p>
          </div>
          <Link
            href={`/admin/institutions/${institution.id}/submissions`}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            View Stored Submissions &rarr;
          </Link>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <form
            onSubmit={handleBulkContactCsv}
            className="space-y-3 rounded-lg border border-slate-200 p-4"
          >
            <h3 className="text-sm font-semibold text-slate-900">
              Mode 1: Names &amp; Contact CSV/XLSX
            </h3>
            <p className="text-xs text-slate-600">
              Upload a lightweight sheet with student name + phone/email to
              create records and generate one unique link per student.
            </p>
            <input
              type="file"
              accept=".csv,.xlsx"
              required
              onChange={(e) => setContactFile(e.target.files?.[0] ?? null)}
              className="block w-full text-xs text-slate-700"
            />
            <button
              type="submit"
              disabled={bulkBusy || !contactFile || !assignmentVersionId}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {bulkBusy ? "Generating..." : "Upload Contact List & Generate Links"}
            </button>
          </form>

          <div className="space-y-3 rounded-lg border border-slate-200 p-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Mode 2: Existing Full School Roster
            </h3>
            <p className="text-xs text-slate-600">
              Already imported a full roster under{" "}
              <Link
                href={`/admin/institutions/${institution.id}/students`}
                className="font-medium text-slate-900 underline"
              >
                Students &amp; Imports
              </Link>
              ? Generate unique prefilled links for every student without an
              active link.
            </p>
            <button
              type="button"
              disabled={bulkBusy || !assignmentVersionId}
              onClick={() => void handleBulkFromRoster()}
              className="rounded-md border border-slate-900 px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:opacity-50"
            >
              {bulkBusy ? "Generating..." : "Generate Links for Roster"}
            </button>
          </div>
        </div>

        {bulkSummary && bulkSummary.createdCount > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs">
            <span className="text-emerald-900">
              Created <strong>{bulkSummary.createdCount}</strong> unique links
              {bulkSummary.invalidCount > 0
                ? ` (${bulkSummary.invalidCount} rows skipped)`
                : ""}
              .
            </span>
            <button
              type="button"
              onClick={() =>
                downloadLinksCsv(
                  bulkSummary.linksCsv,
                  `${institution.code}-${bulkSummary.mode.toLowerCase()}`
                )
              }
              className="rounded bg-emerald-700 px-3 py-1.5 font-medium text-white hover:bg-emerald-800"
            >
              Download Unique Links CSV
            </button>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          Existing Links ({links.length})
        </h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-4">Label</th>
                <th className="py-2 pr-4">Type / Target</th>
                <th className="py-2 pr-4">Form</th>
                <th className="py-2 pr-4">Usage</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {links.map((l) => (
                <tr key={l.id}>
                  <td className="py-2 pr-4 font-medium text-slate-900">
                    {l.label}
                  </td>
                  <td className="py-2 pr-4 text-xs text-slate-600">
                    {l.linkType}
                    {l.student ? ` · ${l.student.fullName}` : ""}
                  </td>
                  <td className="py-2 pr-4 text-xs text-slate-600">
                    {l.assignmentVersion.templateVersion.template.name} v
                    {l.assignmentVersion.templateVersion.versionNumber}
                  </td>
                  <td className="py-2 pr-4 font-mono text-xs">
                    {l.submissionCount} / {l.maxSubmissions}
                  </td>
                  <td className="py-2 pr-4">
                    <span
                      className={`rounded px-2 py-0.5 text-xs font-medium ${
                        l.status === "ACTIVE"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {l.status}
                    </span>
                  </td>
                  <td className="py-2">
                    {l.status === "ACTIVE" && (
                      <button
                        type="button"
                        onClick={() => handleRevoke(l.id)}
                        className="rounded border border-red-300 px-2 py-0.5 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {links.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-4 text-center text-slate-500">
                    No submission links generated yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}


"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";

interface EligibleSubmission {
  id: string;
  student: { id: string; fullName: string; admissionNumber: string | null } | null;
  revisions: Array<{
    id: string;
    revisionNumber: number;
    answers: Record<string, unknown>;
  }>;
}

interface BatchItem {
  id: string;
  name: string;
  status: string;
  createdAt: string;
  academicYear: { id: string; name: string };
  _count: { items: number; exportJobs: number };
}

interface ExportJobItem {
  id: string;
  status: string;
  rowCount: number;
  photoCount: number;
  errorMessage: string | null;
  createdAt: string;
  batch: { id: string; name: string } | null;
}

export function ProductionBatchesWorkspace({
  institution,
  academicYears,
}: {
  institution: { id: string; name: string; code: string };
  academicYears: Array<{ id: string; name: string; isCurrent: boolean }>;
}) {
  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [eligible, setEligible] = useState<EligibleSubmission[]>([]);
  const [exportJobs, setExportJobs] = useState<ExportJobItem[]>([]);
  const [selectedSubIds, setSelectedSubIds] = useState<string[]>([]);
  const [batchName, setBatchName] = useState("Production Batch 1");
  const [academicYearId, setAcademicYearId] = useState(
    academicYears[0]?.id ?? ""
  );
  const [columnOrderText, setColumnOrderText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    const res = await fetch(`/api/institutions/${institution.id}/batches`);
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Failed to load production batches");
      return;
    }
    setBatches(data.batches ?? []);
    setEligible(data.eligibleSubmissions ?? []);
    setExportJobs(data.exportJobs ?? []);
  }, [institution.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function toggleSubmission(id: string) {
    setSelectedSubIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleCreateBatch(e: FormEvent) {
    e.preventDefault();
    if (selectedSubIds.length === 0 || !academicYearId) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/institutions/${institution.id}/batches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: batchName.trim(),
          academicYearId,
          submissionIds: selectedSubIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to create batch");
        return;
      }
      setNotice(
        `Created locked batch "${data.batch.name}" with ${data.batch._count.items} approved record(s).`
      );
      setSelectedSubIds([]);
      await loadData();
    } catch {
      setError("Network error while creating batch");
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateExport(batchId: string) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const columnOrder = columnOrderText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch(`/api/institutions/${institution.id}/exports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchId,
          ...(columnOrder.length > 0 ? { columnOrder } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Export failed");
        return;
      }
      setNotice(
        `Export completed: ${data.exportJob.rowCount} row(s), ${data.exportJob.photoCount} photo(s).`
      );
      await loadData();
    } catch {
      setError("Network error while generating export");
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
            {institution.name} ({institution.code}) — Production Batches &amp; Exports
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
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

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          Create Production Batch ({eligible.length} Manufacturer-Approved Ready)
        </h2>
        <form onSubmit={handleCreateBatch} className="mt-3 space-y-4">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              required
              value={batchName}
              onChange={(e) => setBatchName(e.target.value)}
              placeholder="Batch name"
              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
            />
            <select
              value={academicYearId}
              onChange={(e) => setAcademicYearId(e.target.value)}
              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
            >
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name} {y.isCurrent ? "(Current)" : ""}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setSelectedSubIds(eligible.map((s) => s.id))}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Select All
            </button>
            <button
              type="submit"
              disabled={busy || selectedSubIds.length === 0}
              className="rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Lock Selected into Batch ({selectedSubIds.length})
            </button>
          </div>

          {eligible.length === 0 ? (
            <p className="text-xs text-slate-500">
              No unbatched MANUFACTURER_APPROVED submissions yet. Approve records in{" "}
              <Link href="/admin/manufacturer/review" className="underline">
                Manufacturer Review
              </Link>
              .
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
              {eligible.map((sub) => (
                <li key={sub.id} className="flex items-center gap-3 px-3 py-2">
                  <input
                    type="checkbox"
                    checked={selectedSubIds.includes(sub.id)}
                    onChange={() => toggleSubmission(sub.id)}
                  />
                  <span className="font-medium text-slate-900">
                    {sub.student?.fullName ??
                      String(sub.revisions[0]?.answers?.fullName ?? "Unlinked")}
                  </span>
                  <span className="font-mono text-xs text-slate-500">
                    {sub.student?.admissionNumber ?? sub.id} · rev{" "}
                    {sub.revisions[0]?.revisionNumber ?? 1}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">
            Production Batches ({batches.length})
          </h2>
          <input
            type="text"
            placeholder="Optional column keys (e.g. fullName,bloodGroup)"
            value={columnOrderText}
            onChange={(e) => setColumnOrderText(e.target.value)}
            className="w-80 rounded-md border border-slate-300 px-2.5 py-1 text-xs"
          />
        </div>
        <ul className="mt-3 divide-y divide-slate-100 text-sm">
          {batches.map((b) => (
            <li
              key={b.id}
              className="flex flex-wrap items-center justify-between gap-3 py-2.5"
            >
              <div>
                <span className="font-medium text-slate-900">{b.name}</span>
                <span className="ml-2 text-xs text-slate-500">
                  {b.academicYear.name} · {b._count.items} record(s) · {b.status}
                </span>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGenerateExport(b.id)}
                className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                Generate Excel + Photo ZIP
              </button>
            </li>
          ))}
          {batches.length === 0 && (
            <li className="py-3 text-slate-500">No production batches yet.</li>
          )}
        </ul>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          Export History ({exportJobs.length})
        </h2>
        <ul className="mt-3 divide-y divide-slate-100 text-sm">
          {exportJobs.map((job) => (
            <li
              key={job.id}
              className="flex flex-wrap items-center justify-between gap-3 py-2.5"
            >
              <div>
                <span className="font-medium text-slate-900">
                  {job.batch?.name ?? job.id}
                </span>
                <span className="ml-2 text-xs text-slate-500">
                  {job.status} · {job.rowCount} row(s) · {job.photoCount} photo(s)
                </span>
                {job.errorMessage && (
                  <p className="text-xs text-red-600">{job.errorMessage}</p>
                )}
              </div>
              {job.status === "COMPLETED" && (
                <div className="flex flex-wrap gap-2 text-xs">
                  <a
                    href={`/api/institutions/${institution.id}/exports/${job.id}/download?file=workbook`}
                    className="rounded border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Excel (.xlsx)
                  </a>
                  <a
                    href={`/api/institutions/${institution.id}/exports/${job.id}/download?file=photos`}
                    className="rounded border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Photos (.zip)
                  </a>
                  <a
                    href={`/api/institutions/${institution.id}/exports/${job.id}/download?file=manifest`}
                    className="rounded border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Manifest (.csv)
                  </a>
                </div>
              )}
            </li>
          ))}
          {exportJobs.length === 0 && (
            <li className="py-3 text-slate-500">No exports generated yet.</li>
          )}
        </ul>
      </section>
    </div>
  );
}

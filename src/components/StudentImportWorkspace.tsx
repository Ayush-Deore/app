"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";

interface AcademicYearItem {
  id: string;
  name: string;
  isCurrent: boolean;
}

interface StudentItem {
  id: string;
  admissionNumber: string | null;
  fullName: string;
  guardianName: string | null;
  guardianPhone: string | null;
  isVerified: boolean;
  sourceSystem: string;
  enrollments: Array<{
    className: string | null;
    divisionName: string | null;
    rollNumber: string | null;
  }>;
}

interface PreviewBatch {
  id: string;
  fileName: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  additionCount: number;
  unchangedCount: number;
  changedCount: number;
  conflictCount: number;
  status: string;
}

interface PreviewRow {
  rowNumber: number;
  reconciliationStatus: string;
  validationErrors: string[];
  normalizedData: {
    admissionNumber: string | null;
    fullName: string;
    className: string | null;
    divisionName: string | null;
  } | null;
  diffSummary: Array<{
    field: string;
    oldValue: string | null;
    newValue: string | null;
    isVerifiedField: boolean;
  }>;
}

interface ImportBatchItem {
  id: string;
  fileName: string;
  fileType: string;
  status: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  additionCount: number;
  changedCount: number;
  conflictCount: number;
  createdAt: string;
}

export function StudentImportWorkspace({
  institution,
  academicYears,
}: {
  institution: { id: string; name: string; code: string };
  academicYears: AcademicYearItem[];
}) {
  const [selectedYearId, setSelectedYearId] = useState(
    academicYears[0]?.id ?? ""
  );
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [batches, setBatches] = useState<ImportBatchItem[]>([]);
  const [search, setSearch] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [profileName, setProfileName] = useState("");
  const [previewBatch, setPreviewBatch] = useState<PreviewBatch | null>(null);
  const [previewRows, setPreviewRows] = useState<PreviewRow[]>([]);
  const [detectedHeaders, setDetectedHeaders] = useState<string[]>([]);
  const [customMapping, setCustomMapping] = useState<Record<string, string>>(
    {}
  );
  const [resolutionPolicy, setResolutionPolicy] = useState<
    "SKIP_VERIFIED" | "OVERWRITE_CONFLICTS"
  >("SKIP_VERIFIED");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    const [sRes, iRes] = await Promise.all([
      fetch(
        `/api/institutions/${institution.id}/students?q=${encodeURIComponent(
          search
        )}&academicYearId=${encodeURIComponent(selectedYearId)}`
      ),
      fetch(`/api/institutions/${institution.id}/imports`),
    ]);
    if (sRes.ok) {
      const sData = await sRes.json();
      setStudents(sData.students ?? []);
    }
    if (iRes.ok) {
      const iData = await iRes.json();
      setBatches(iData.batches ?? []);
    }
  }, [institution.id, search, selectedYearId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function runPreview(overrideMapping?: Record<string, string>) {
    if (!file || !selectedYearId) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("academicYearId", selectedYearId);
      if (profileName.trim()) {
        fd.append("saveProfileName", profileName.trim());
      }
      if (overrideMapping) {
        fd.append("mapping", JSON.stringify(overrideMapping));
      }
      const res = await fetch(
        `/api/institutions/${institution.id}/imports/preview`,
        {
          method: "POST",
          body: fd,
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Preview failed");
        return;
      }
      setPreviewBatch(data.batch);
      setPreviewRows(data.previewRows ?? []);
      setDetectedHeaders(data.headers ?? []);
      setCustomMapping(data.mapping ?? {});
      setNotice(`Previewed ${data.batch.totalRows} rows from ${file.name}`);
      await loadData();
    } catch {
      setError("Network error during preview");
    } finally {
      setBusy(false);
    }
  }

  async function handlePreview(e: FormEvent) {
    e.preventDefault();
    await runPreview();
  }

  async function handleCommit() {
    if (!previewBatch) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch(
        `/api/institutions/${institution.id}/imports/${previewBatch.id}/commit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resolutionPolicy }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Commit failed");
        return;
      }
      setNotice(
        `Committed batch: ${data.createdCount} created, ${data.updatedCount} updated, ${data.skippedCount} skipped.`
      );
      setPreviewBatch((prev) =>
        prev ? { ...prev, status: "COMMITTED" } : null
      );
      await loadData();
    } catch {
      setError("Network error during commit");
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
            {institution.name} ({institution.code}) — Student Registry &amp;
            Imports
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-600">
            Academic Year:
          </label>
          <select
            value={selectedYearId}
            onChange={(e) => setSelectedYearId(e.target.value)}
            className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
          >
            {academicYears.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name} {y.isCurrent ? "(Current)" : ""}
              </option>
            ))}
          </select>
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

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          Import Roster (.xlsx / .csv)
        </h2>
        <form
          onSubmit={handlePreview}
          className="mt-3 flex flex-wrap items-center gap-3"
        >
          <input
            type="file"
            accept=".csv,.xlsx"
            required
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="text-sm text-slate-700"
          />
          <input
            type="text"
            placeholder="Optional: save mapping profile name"
            value={profileName}
            onChange={(e) => setProfileName(e.target.value)}
            className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
          />
          <button
            type="submit"
            disabled={busy || !file || !selectedYearId}
            className="rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {busy ? "Processing..." : "Upload & Preview"}
          </button>
        </form>

        {previewBatch && (
          <div className="mt-5 space-y-4 border-t border-slate-100 pt-4">
            {detectedHeaders.length > 0 && previewBatch.status !== "COMMITTED" && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Column Mapping Overrides
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runPreview(customMapping)}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                  >
                    Re-Preview with Custom Mapping
                  </button>
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-3 md:grid-cols-4">
                  {[
                    "admissionNumber",
                    "fullName",
                    "dateOfBirth",
                    "className",
                    "divisionName",
                    "guardianName",
                    "guardianPhone",
                    "guardianEmail",
                  ].map((fieldKey) => (
                    <label key={fieldKey} className="block text-[11px]">
                      <span className="font-mono text-slate-600">
                        {fieldKey}
                      </span>
                      <select
                        value={customMapping[fieldKey] ?? ""}
                        onChange={(e) =>
                          setCustomMapping((prev) => ({
                            ...prev,
                            [fieldKey]: e.target.value,
                          }))
                        }
                        className="mt-0.5 w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-xs"
                      >
                        <option value="">(Unmapped)</option>
                        {detectedHeaders.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded bg-slate-100 px-2 py-1 font-medium">
                  Total: {previewBatch.totalRows}
                </span>
                <span className="rounded bg-emerald-50 px-2 py-1 font-medium text-emerald-700">
                  Additions: {previewBatch.additionCount}
                </span>
                <span className="rounded bg-slate-100 px-2 py-1 text-slate-700">
                  Unchanged: {previewBatch.unchangedCount}
                </span>
                <span className="rounded bg-blue-50 px-2 py-1 font-medium text-blue-700">
                  Changed: {previewBatch.changedCount}
                </span>
                <span className="rounded bg-amber-50 px-2 py-1 font-medium text-amber-700">
                  Conflicts: {previewBatch.conflictCount}
                </span>
                <span className="rounded bg-red-50 px-2 py-1 font-medium text-red-700">
                  Invalid: {previewBatch.invalidRows}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {previewBatch.invalidRows > 0 && (
                  <a
                    href={`/api/institutions/${institution.id}/imports/${previewBatch.id}/errors`}
                    className="rounded-md border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    Download Error CSV
                  </a>
                )}
                {previewBatch.status !== "COMMITTED" && (
                  <>
                    <select
                      value={resolutionPolicy}
                      onChange={(e) =>
                        setResolutionPolicy(
                          e.target.value as
                            | "SKIP_VERIFIED"
                            | "OVERWRITE_CONFLICTS"
                        )
                      }
                      className="rounded-md border border-slate-300 px-2 py-1.5 text-xs"
                    >
                      <option value="SKIP_VERIFIED">
                        Skip Verified Conflicts (Safe)
                      </option>
                      <option value="OVERWRITE_CONFLICTS">
                        Overwrite Conflicts
                      </option>
                    </select>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleCommit}
                      className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      Commit Valid Rows
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="max-h-64 overflow-auto rounded border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="p-2">Row</th>
                    <th className="p-2">Status</th>
                    <th className="p-2">Adm No</th>
                    <th className="p-2">Student Name</th>
                    <th className="p-2">Details / Errors</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewRows.map((r) => (
                    <tr key={r.rowNumber}>
                      <td className="p-2 font-mono">{r.rowNumber}</td>
                      <td className="p-2 font-medium">
                        {r.reconciliationStatus}
                      </td>
                      <td className="p-2">
                        {r.normalizedData?.admissionNumber ?? "—"}
                      </td>
                      <td className="p-2">
                        {r.normalizedData?.fullName ?? "—"}
                      </td>
                      <td className="p-2 text-slate-600">
                        {r.validationErrors.length > 0
                          ? r.validationErrors.join("; ")
                          : r.diffSummary.length > 0
                          ? r.diffSummary
                              .map(
                                (d) =>
                                  `${d.field}: "${d.oldValue ?? ""}" -> "${
                                    d.newValue ?? ""
                                  }"${d.isVerifiedField ? " [VERIFIED]" : ""}`
                              )
                              .join("; ")
                          : "Ready"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            Canonical Student Registry ({students.length})
          </h2>
          <input
            type="search"
            placeholder="Search name or admission no..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
          />
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-4">Adm No</th>
                <th className="py-2 pr-4">Full Name</th>
                <th className="py-2 pr-4">Class / Div</th>
                <th className="py-2 pr-4">Guardian</th>
                <th className="py-2">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {students.map((s) => (
                <tr key={s.id}>
                  <td className="py-2 pr-4 font-mono text-xs">
                    {s.admissionNumber ?? "—"}
                  </td>
                  <td className="py-2 pr-4 font-medium text-slate-900">
                    {s.fullName}
                  </td>
                  <td className="py-2 pr-4 text-slate-600">
                    {s.enrollments[0]
                      ? `${s.enrollments[0].className ?? ""} ${
                          s.enrollments[0].divisionName ?? ""
                        }`.trim() || "—"
                      : "—"}
                  </td>
                  <td className="py-2 pr-4 text-slate-600">
                    {s.guardianName ?? "—"}
                  </td>
                  <td className="py-2 text-xs text-slate-500">
                    {s.sourceSystem}
                  </td>
                </tr>
              ))}
              {students.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-slate-500">
                    No students recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          Import Batch History ({batches.length})
        </h2>
        <ul className="mt-3 divide-y divide-slate-100 text-xs">
          {batches.map((b) => (
            <li key={b.id} className="flex items-center justify-between py-2">
              <div>
                <span className="font-medium text-slate-900">{b.fileName}</span>
                <span className="ml-2 text-slate-500">
                  ({b.fileType} · {b.totalRows} rows · +{b.additionCount} / ~
                  {b.changedCount} / !{b.invalidRows})
                </span>
              </div>
              <div className="flex items-center gap-2">
                {b.invalidRows > 0 && (
                  <a
                    href={`/api/institutions/${institution.id}/imports/${b.id}/errors`}
                    className="text-red-700 underline"
                  >
                    Errors CSV
                  </a>
                )}
                <span className="rounded bg-slate-100 px-2 py-0.5 font-medium">
                  {b.status}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}


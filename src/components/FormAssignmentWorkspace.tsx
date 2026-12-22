"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";

interface PublishedVersionOption {
  versionId: string;
  label: string;
}

interface AssignmentItem {
  id: string;
  name: string;
  className: string | null;
  divisionName: string | null;
  academicYear?: { id: string; name: string } | null;
  versions: Array<{
    id: string;
    versionNumber: number;
    isActive: boolean;
    templateVersion: {
      versionNumber: number;
      template: { name: string };
    };
  }>;
}

export function FormAssignmentWorkspace({
  institution,
  academicYears,
}: {
  institution: { id: string; name: string; code: string };
  academicYears: Array<{ id: string; name: string }>;
}) {
  const [publishedOptions, setPublishedOptions] = useState<
    PublishedVersionOption[]
  >([]);
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [name, setName] = useState("Student ID Intake 2026-27");
  const [templateVersionId, setTemplateVersionId] = useState("");
  const [academicYearId, setAcademicYearId] = useState(
    academicYears[0]?.id ?? ""
  );
  const [className, setClassName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [tRes, aRes] = await Promise.all([
      fetch("/api/forms/templates?publishedOnly=true"),
      fetch(`/api/institutions/${institution.id}/form-assignments`),
    ]);

    if (tRes.ok) {
      const tData = await tRes.json();
      const opts: PublishedVersionOption[] = [];
      for (const t of tData.templates ?? []) {
        for (const v of t.versions ?? []) {
          opts.push({
            versionId: v.id,
            label: `${t.name} (v${v.versionNumber})`,
          });
        }
      }
      setPublishedOptions(opts);
      if (!templateVersionId && opts[0]) {
        setTemplateVersionId(opts[0].versionId);
      }
    }

    if (aRes.ok) {
      const aData = await aRes.json();
      setAssignments(aData.assignments ?? []);
    }
  }, [institution.id, templateVersionId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleAssign(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch(
      `/api/institutions/${institution.id}/form-assignments`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          templateVersionId,
          academicYearId: academicYearId || null,
          className: className || null,
        }),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Failed to assign form");
      return;
    }
    setNotice(`Assigned "${data.assignment.name}"`);
    await loadData();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <header className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <Link
          href="/admin"
          className="text-xs font-medium text-slate-500 hover:text-slate-900"
        >
          &larr; Back to Admin Dashboard
        </Link>
        <h1 className="mt-1 text-lg font-semibold text-slate-900">
          {institution.name} ({institution.code}) — Form Assignments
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
          Assign Published Form Version
        </h2>
        <form onSubmit={handleAssign} className="mt-3 flex flex-wrap gap-2">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Assignment Name"
            className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
          />
          <select
            required
            value={templateVersionId}
            onChange={(e) => setTemplateVersionId(e.target.value)}
            className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
          >
            {publishedOptions.length === 0 && (
              <option value="">No published templates yet</option>
            )}
            {publishedOptions.map((o) => (
              <option key={o.versionId} value={o.versionId}>
                {o.label}
              </option>
            ))}
          </select>
          <select
            value={academicYearId}
            onChange={(e) => setAcademicYearId(e.target.value)}
            className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
          >
            <option value="">All Academic Years</option>
            {academicYears.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            placeholder="Optional Class (e.g. 5)"
            value={className}
            onChange={(e) => setClassName(e.target.value)}
            className="w-36 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
          />
          <button
            type="submit"
            disabled={!templateVersionId}
            className="rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            Assign Form
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          Configured Assignments ({assignments.length})
        </h2>
        <ul className="mt-3 divide-y divide-slate-100 text-sm">
          {assignments.map((a) => (
            <li key={a.id} className="flex items-center justify-between py-2.5">
              <div>
                <span className="font-medium text-slate-900">{a.name}</span>
                <span className="ml-2 text-xs text-slate-500">
                  {a.academicYear?.name ?? "All Years"}
                  {a.className ? ` · Class ${a.className}` : ""}
                </span>
              </div>
              <div className="text-xs text-slate-600">
                {a.versions[0]
                  ? `${a.versions[0].templateVersion.template.name} v${a.versions[0].templateVersion.versionNumber} (Assignment v${a.versions[0].versionNumber})`
                  : "—"}
              </div>
            </li>
          ))}
          {assignments.length === 0 && (
            <li className="py-3 text-slate-500">No form assignments yet.</li>
          )}
        </ul>
      </section>
    </div>
  );
}


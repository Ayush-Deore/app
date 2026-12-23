"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";

interface SectionItem {
  id: string;
  name: string;
}

interface DivisionItem {
  id: string;
  name: string;
  sections: SectionItem[];
}

interface ClassItem {
  id: string;
  name: string;
  sortOrder: number;
  divisions: DivisionItem[];
}

interface AcademicYearItem {
  id: string;
  name: string;
  isCurrent: boolean;
  classes: ClassItem[];
}

export function AcademicHierarchyWorkspace({
  institution,
}: {
  institution: { id: string; name: string; code: string };
}) {
  const [years, setYears] = useState<AcademicYearItem[]>([]);
  const [yearName, setYearName] = useState("");
  const [isCurrent, setIsCurrent] = useState(false);

  const [classYearId, setClassYearId] = useState("");
  const [className, setClassName] = useState("");

  const [divClassId, setDivClassId] = useState("");
  const [divName, setDivName] = useState("");

  const [secDivId, setSecDivId] = useState("");
  const [secName, setSecName] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAcademic = useCallback(async () => {
    const res = await fetch(
      `/api/orgs/institutions/${institution.id}/academic`
    );
    if (res.ok) {
      const data = await res.json();
      const list = (data.academicYears ?? []) as AcademicYearItem[];
      setYears(list);
      if (!classYearId && list[0]) setClassYearId(list[0].id);
      const firstClass = list.flatMap((y) => y.classes)[0];
      if (!divClassId && firstClass) setDivClassId(firstClass.id);
      const firstDiv = list.flatMap((y) => y.classes).flatMap((c) => c.divisions)[0];
      if (!secDivId && firstDiv) setSecDivId(firstDiv.id);
    }
  }, [classYearId, divClassId, institution.id, secDivId]);

  useEffect(() => {
    void loadAcademic();
  }, [loadAcademic]);

  async function mutate(payload: Record<string, unknown>, successMsg: string) {
    setError(null);
    setNotice(null);
    const res = await fetch(
      `/api/orgs/institutions/${institution.id}/academic`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Failed to save academic item");
      return false;
    }
    setNotice(successMsg);
    await loadAcademic();
    return true;
  }

  async function handleAddYear(e: FormEvent) {
    e.preventDefault();
    if (await mutate({ kind: "academic_year", name: yearName, isCurrent }, `Added ${yearName}`)) {
      setYearName("");
      setIsCurrent(false);
    }
  }

  async function handleAddClass(e: FormEvent) {
    e.preventDefault();
    if (
      await mutate(
        { kind: "class", academicYearId: classYearId, name: className },
        `Added class ${className}`
      )
    ) {
      setClassName("");
    }
  }

  async function handleAddDivision(e: FormEvent) {
    e.preventDefault();
    if (
      await mutate(
        { kind: "division", classId: divClassId, name: divName },
        `Added division ${divName}`
      )
    ) {
      setDivName("");
    }
  }

  async function handleAddSection(e: FormEvent) {
    e.preventDefault();
    if (
      await mutate(
        { kind: "section", divisionId: secDivId, name: secName },
        `Added section ${secName}`
      )
    ) {
      setSecName("");
    }
  }

  const allClasses = years.flatMap((y) =>
    y.classes.map((c) => ({ id: c.id, label: `${y.name} · ${c.name}` }))
  );
  const allDivisions = years.flatMap((y) =>
    y.classes.flatMap((c) =>
      c.divisions.map((d) => ({
        id: d.id,
        label: `${y.name} · ${c.name} · ${d.name}`,
      }))
    )
  );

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
          {institution.name} ({institution.code}) — Academic Hierarchy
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

      <div className="grid gap-4 md:grid-cols-2">
        <form
          onSubmit={handleAddYear}
          className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <h2 className="text-sm font-semibold text-slate-900">
            Add Academic Year
          </h2>
          <div className="flex items-center gap-2">
            <input
              type="text"
              required
              placeholder="e.g. 2027-2028"
              value={yearName}
              onChange={(e) => setYearName(e.target.value)}
              className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-sm"
            />
            <label className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={isCurrent}
                onChange={(e) => setIsCurrent(e.target.checked)}
              />
              Current
            </label>
            <button
              type="submit"
              className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
            >
              Add
            </button>
          </div>
        </form>

        <form
          onSubmit={handleAddClass}
          className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <h2 className="text-sm font-semibold text-slate-900">Add Class</h2>
          <div className="flex gap-2">
            <select
              value={classYearId}
              onChange={(e) => setClassYearId(e.target.value)}
              className="rounded border border-slate-300 px-2 py-1.5 text-sm"
            >
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              placeholder="Class name (e.g. Grade 5)"
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-sm"
            />
            <button
              type="submit"
              disabled={!classYearId}
              className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              Add
            </button>
          </div>
        </form>

        <form
          onSubmit={handleAddDivision}
          className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <h2 className="text-sm font-semibold text-slate-900">Add Division</h2>
          <div className="flex gap-2">
            <select
              value={divClassId}
              onChange={(e) => setDivClassId(e.target.value)}
              className="rounded border border-slate-300 px-2 py-1.5 text-sm"
            >
              {allClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              placeholder="Division (e.g. A)"
              value={divName}
              onChange={(e) => setDivName(e.target.value)}
              className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-sm"
            />
            <button
              type="submit"
              disabled={!divClassId}
              className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              Add
            </button>
          </div>
        </form>

        <form
          onSubmit={handleAddSection}
          className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <h2 className="text-sm font-semibold text-slate-900">
            Add Section (Optional)
          </h2>
          <div className="flex gap-2">
            <select
              value={secDivId}
              onChange={(e) => setSecDivId(e.target.value)}
              className="rounded border border-slate-300 px-2 py-1.5 text-sm"
            >
              {allDivisions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              placeholder="Section (e.g. Morning)"
              value={secName}
              onChange={(e) => setSecName(e.target.value)}
              className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-sm"
            />
            <button
              type="submit"
              disabled={!secDivId}
              className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              Add
            </button>
          </div>
        </form>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          Configured Hierarchy
        </h2>
        <div className="mt-3 space-y-4">
          {years.map((y) => (
            <div key={y.id} className="rounded-lg border border-slate-200 p-3">
              <div className="font-semibold text-slate-900">
                {y.name}{" "}
                {y.isCurrent && (
                  <span className="ml-1 rounded bg-emerald-50 px-1.5 py-0.5 text-xs text-emerald-700">
                    Current
                  </span>
                )}
              </div>
              {y.classes.length === 0 ? (
                <p className="mt-1 text-xs text-slate-500">No classes yet.</p>
              ) : (
                <ul className="mt-2 space-y-1 text-xs text-slate-700">
                  {y.classes.map((c) => (
                    <li key={c.id}>
                      <strong>{c.name}</strong>:{" "}
                      {c.divisions.length > 0
                        ? c.divisions
                            .map((d) =>
                              d.sections.length > 0
                                ? `${d.name} (${d.sections
                                    .map((s) => s.name)
                                    .join(", ")})`
                                : d.name
                            )
                            .join(" · ")
                        : "No divisions"}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

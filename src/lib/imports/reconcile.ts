import { ReconciliationStatus } from "@prisma/client";
import { ColumnMapping, ParsedRow } from "@/lib/imports/parser";

export interface NormalizedStudentRow {
  admissionNumber: string | null;
  fullName: string;
  dateOfBirth: string | null; // ISO YYYY-MM-DD
  gender: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  guardianEmail: string | null;
  bloodGroup: string | null;
  address: string | null;
  className: string | null;
  divisionName: string | null;
  sectionName: string | null;
  rollNumber: string | null;
}

export interface ExistingStudentSnapshot {
  id: string;
  admissionNumber: string | null;
  fullName: string;
  dateOfBirth: Date | null;
  gender: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  guardianEmail: string | null;
  bloodGroup: string | null;
  address: string | null;
  isVerified: boolean;
  verifiedFields: string[];
  enrollment?: {
    className: string | null;
    divisionName: string | null;
    sectionName: string | null;
    rollNumber: string | null;
  } | null;
}

export interface FieldDiff {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  isVerifiedField: boolean;
}

export interface ReconciledRowResult {
  rowNumber: number;
  rawData: Record<string, string>;
  normalizedData: NormalizedStudentRow | null;
  validationErrors: string[];
  reconciliationStatus: ReconciliationStatus;
  matchedStudentId: string | null;
  diffSummary: FieldDiff[];
}

function readMapped(
  raw: Record<string, string>,
  mapping: ColumnMapping,
  field: keyof ColumnMapping
): string | null {
  const col = mapping[field];
  if (!col) return null;
  const val = (raw[col] ?? "").trim();
  return val === "" ? null : val;
}

function parseIsoDate(input: string): string | null {
  const trimmed = input.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const d = new Date(`${trimmed}T00:00:00.000Z`);
    return Number.isNaN(d.getTime()) ? null : trimmed;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

export function reconcileImportRows(
  rows: ParsedRow[],
  mapping: ColumnMapping,
  existingStudents: ExistingStudentSnapshot[]
): ReconciledRowResult[] {
  const byAdmissionNumber = new Map<string, ExistingStudentSnapshot>();
  for (const s of existingStudents) {
    if (s.admissionNumber) {
      byAdmissionNumber.set(s.admissionNumber.trim().toUpperCase(), s);
    }
  }

  const seenAdmissionInFile = new Map<string, number>();
  const results: ReconciledRowResult[] = [];

  for (const row of rows) {
    const errors: string[] = [];
    const admissionNumber = readMapped(row.raw, mapping, "admissionNumber");
    const fullName = readMapped(row.raw, mapping, "fullName") ?? "";
    const dobRaw = readMapped(row.raw, mapping, "dateOfBirth");
    const guardianEmail = readMapped(row.raw, mapping, "guardianEmail");

    if (!fullName) {
      errors.push("fullName is required");
    }

    let dateOfBirth: string | null = null;
    if (dobRaw) {
      dateOfBirth = parseIsoDate(dobRaw);
      if (!dateOfBirth) {
        errors.push(`Invalid dateOfBirth: "${dobRaw}"`);
      }
    }

    if (guardianEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardianEmail)) {
      errors.push(`Invalid guardianEmail: "${guardianEmail}"`);
    }

    if (admissionNumber) {
      const key = admissionNumber.trim().toUpperCase();
      const firstRow = seenAdmissionInFile.get(key);
      if (firstRow !== undefined) {
        errors.push(
          `Duplicate admissionNumber "${admissionNumber}" in file (first seen at row ${firstRow})`
        );
      } else {
        seenAdmissionInFile.set(key, row.rowNumber);
      }
    }

    if (errors.length > 0) {
      results.push({
        rowNumber: row.rowNumber,
        rawData: row.raw,
        normalizedData: null,
        validationErrors: errors,
        reconciliationStatus: ReconciliationStatus.INVALID,
        matchedStudentId: null,
        diffSummary: [],
      });
      continue;
    }

    const normalized: NormalizedStudentRow = {
      admissionNumber,
      fullName,
      dateOfBirth,
      gender: readMapped(row.raw, mapping, "gender"),
      guardianName: readMapped(row.raw, mapping, "guardianName"),
      guardianPhone: readMapped(row.raw, mapping, "guardianPhone"),
      guardianEmail,
      bloodGroup: readMapped(row.raw, mapping, "bloodGroup"),
      address: readMapped(row.raw, mapping, "address"),
      className: readMapped(row.raw, mapping, "className"),
      divisionName: readMapped(row.raw, mapping, "divisionName"),
      sectionName: readMapped(row.raw, mapping, "sectionName"),
      rollNumber: readMapped(row.raw, mapping, "rollNumber"),
    };

    const existing = admissionNumber
      ? byAdmissionNumber.get(admissionNumber.trim().toUpperCase())
      : undefined;

    if (!existing) {
      results.push({
        rowNumber: row.rowNumber,
        rawData: row.raw,
        normalizedData: normalized,
        validationErrors: [],
        reconciliationStatus: ReconciliationStatus.VALID_NEW,
        matchedStudentId: null,
        diffSummary: [],
      });
      continue;
    }

    const diffs: FieldDiff[] = [];
    const existingDob = existing.dateOfBirth
      ? existing.dateOfBirth.toISOString().slice(0, 10)
      : null;

    const comparisons: Array<[string, string | null, string | null]> = [
      ["fullName", existing.fullName, normalized.fullName],
      ["dateOfBirth", existingDob, normalized.dateOfBirth],
      ["gender", existing.gender, normalized.gender],
      ["guardianName", existing.guardianName, normalized.guardianName],
      ["guardianPhone", existing.guardianPhone, normalized.guardianPhone],
      ["guardianEmail", existing.guardianEmail, normalized.guardianEmail],
      ["bloodGroup", existing.bloodGroup, normalized.bloodGroup],
      ["address", existing.address, normalized.address],
      [
        "className",
        existing.enrollment?.className ?? null,
        normalized.className,
      ],
      [
        "divisionName",
        existing.enrollment?.divisionName ?? null,
        normalized.divisionName,
      ],
      [
        "sectionName",
        existing.enrollment?.sectionName ?? null,
        normalized.sectionName,
      ],
      [
        "rollNumber",
        existing.enrollment?.rollNumber ?? null,
        normalized.rollNumber,
      ],
    ];

    for (const [field, oldVal, newVal] of comparisons) {
      if (newVal !== null && (oldVal ?? "") !== newVal) {
        const isVerifiedField =
          existing.isVerified || existing.verifiedFields.includes(field);
        diffs.push({
          field,
          oldValue: oldVal,
          newValue: newVal,
          isVerifiedField,
        });
      }
    }

    let status: ReconciliationStatus = ReconciliationStatus.UNCHANGED;
    if (diffs.some((d) => d.isVerifiedField)) {
      status = ReconciliationStatus.CONFLICT;
    } else if (diffs.length > 0) {
      status = ReconciliationStatus.CHANGED;
    }

    results.push({
      rowNumber: row.rowNumber,
      rawData: row.raw,
      normalizedData: normalized,
      validationErrors: [],
      reconciliationStatus: status,
      matchedStudentId: existing.id,
      diffSummary: diffs,
    });
  }

  return results;
}

export function buildImportErrorsCsv(
  rows: Array<{
    rowNumber: number;
    validationErrors: string[];
    rawData: Record<string, string>;
  }>
): string {
  const escape = (val: string) => {
    if (/[",\n\r]/.test(val)) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };

  const lines = ["row_number,errors,raw_json"];
  for (const r of rows) {
    lines.push(
      [
        String(r.rowNumber),
        escape(r.validationErrors.join("; ")),
        escape(JSON.stringify(r.rawData)),
      ].join(",")
    );
  }
  return lines.join("\r\n");
}


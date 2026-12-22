import { ColumnMapping, ParsedRow } from "@/lib/imports/parser";

export interface ContactRow {
  rowNumber: number;
  fullName: string;
  guardianPhone: string | null;
  guardianEmail: string | null;
  admissionNumber: string | null;
  className: string | null;
  divisionName: string | null;
}

export interface ContactParseResult {
  validRows: ContactRow[];
  invalidRows: Array<{ rowNumber: number; errors: string[] }>;
}

function readCol(
  raw: Record<string, string>,
  mapping: ColumnMapping,
  field: keyof ColumnMapping
): string | null {
  const key = mapping[field];
  if (!key) return null;
  const val = (raw[key] ?? "").trim();
  return val === "" ? null : val;
}

/**
 * Extracts lightweight student name + contact rows for Mode 1 bulk unique link generation.
 * Requires fullName and at least one contact channel (phone or email).
 */
export function parseContactRowsForLinks(
  rows: ParsedRow[],
  mapping: ColumnMapping
): ContactParseResult {
  const validRows: ContactRow[] = [];
  const invalidRows: Array<{ rowNumber: number; errors: string[] }> = [];

  for (const row of rows) {
    const errors: string[] = [];
    const fullName = readCol(row.raw, mapping, "fullName") ?? "";
    const guardianPhone = readCol(row.raw, mapping, "guardianPhone");
    const guardianEmail = readCol(row.raw, mapping, "guardianEmail");

    if (!fullName) {
      errors.push("Student name (fullName) is required");
    }
    if (!guardianPhone && !guardianEmail) {
      errors.push("At least one contact (phone or email) is required");
    }
    if (guardianEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardianEmail)) {
      errors.push(`Invalid email: "${guardianEmail}"`);
    }

    if (errors.length > 0) {
      invalidRows.push({ rowNumber: row.rowNumber, errors });
      continue;
    }

    validRows.push({
      rowNumber: row.rowNumber,
      fullName,
      guardianPhone,
      guardianEmail,
      admissionNumber: readCol(row.raw, mapping, "admissionNumber"),
      className: readCol(row.raw, mapping, "className"),
      divisionName: readCol(row.raw, mapping, "divisionName"),
    });
  }

  return { validRows, invalidRows };
}

export interface GeneratedLinkCsvRow {
  studentId: string;
  fullName: string;
  contactPhone: string | null;
  contactEmail: string | null;
  admissionNumber: string | null;
  submitUrl: string;
  expiresAt: string;
}

function escapeCsvCell(val: string): string {
  if (/[",\n\r]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function buildGeneratedLinksCsv(rows: GeneratedLinkCsvRow[]): string {
  const lines = [
    "student_id,full_name,admission_number,contact_phone,contact_email,submit_url,expires_at",
  ];
  for (const r of rows) {
    lines.push(
      [
        r.studentId,
        escapeCsvCell(r.fullName),
        escapeCsvCell(r.admissionNumber ?? ""),
        escapeCsvCell(r.contactPhone ?? ""),
        escapeCsvCell(r.contactEmail ?? ""),
        escapeCsvCell(r.submitUrl),
        r.expiresAt,
      ].join(",")
    );
  }
  return lines.join("\r\n");
}


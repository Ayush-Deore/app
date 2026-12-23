import ExcelJS from "exceljs";
import JSZip from "jszip";
import { SubmissionStatus } from "@prisma/client";
import type { FormFieldDefinition } from "@/lib/forms/schema";

export class BatchEligibilityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BatchEligibilityError";
  }
}

export interface BatchCandidate {
  id: string;
  status: SubmissionStatus;
  alreadyBatched: boolean;
}

/**
 * Only MANUFACTURER_APPROVED submissions that have not already been added
 * to another ProductionBatch are eligible.
 */
export function validateBatchEligibility(candidates: BatchCandidate[]): void {
  if (candidates.length === 0) {
    throw new BatchEligibilityError(
      "At least one approved submission is required to create a batch."
    );
  }
  const unapproved = candidates.filter(
    (c) => c.status !== SubmissionStatus.MANUFACTURER_APPROVED
  );
  if (unapproved.length > 0) {
    throw new BatchEligibilityError(
      `Only MANUFACTURER_APPROVED submissions can enter a production batch (${unapproved.length} ineligible).`
    );
  }
  const duplicated = candidates.filter((c) => c.alreadyBatched);
  if (duplicated.length > 0) {
    throw new BatchEligibilityError(
      `${duplicated.length} submission(s) are already included in another production batch.`
    );
  }
}

export interface ExportColumnDef {
  key: string;
  header: string;
}

/**
 * Manufacturer-controlled export column order.
 * If manufacturerColumnOrder is provided, only those keys (in that exact order)
 * are emitted; otherwise non-image visible fields are emitted in template order.
 */
export function buildExportColumns(
  effectiveFields: FormFieldDefinition[],
  manufacturerColumnOrder?: string[] | null
): ExportColumnDef[] {
  const byKey = new Map<string, FormFieldDefinition>();
  for (const field of effectiveFields) {
    if (field.type !== "image" && field.visible) {
      byKey.set(field.key, field);
    }
  }

  if (manufacturerColumnOrder && manufacturerColumnOrder.length > 0) {
    const cols: ExportColumnDef[] = [];
    for (const rawKey of manufacturerColumnOrder) {
      const key = rawKey.trim();
      if (!key) continue;
      const field = byKey.get(key);
      if (field) {
        cols.push({
          key: field.key,
          header: field.exportMapping?.trim() || field.label,
        });
      } else {
        cols.push({ key, header: key });
      }
    }
    return cols;
  }

  return [...effectiveFields]
    .filter((f) => f.type !== "image" && f.visible)
    .sort((a, b) => a.order - b.order)
    .map((f) => ({
      key: f.key,
      header: f.exportMapping?.trim() || f.label,
    }));
}

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function extensionFromMimeType(mimeType: string): string {
  return MIME_TO_EXT[mimeType] ?? "bin";
}

/**
 * Confirmed §12 decision: ZIP photos use <studentId>.<ext> when linked,
 * falling back to <submissionId>.<ext> if unlinked.
 */
export function buildPhotoFileName(
  studentId: string | null | undefined,
  submissionId: string,
  mimeType: string
): string {
  const base = (studentId?.trim() || submissionId.trim()).replace(
    /[^a-zA-Z0-9_-]/g,
    "_"
  );
  const ext = extensionFromMimeType(mimeType);
  return `${base}.${ext}`;
}

export interface ManifestRow {
  studentId: string;
  admissionNumber: string;
  fullName: string;
  submissionId: string;
  revisionNumber: number;
  photoField: string;
  photoFileName: string;
  status: string;
}

function escapeCsvCell(val: string): string {
  if (/[",\n\r]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function buildManifestCsv(rows: ManifestRow[]): string {
  const lines = [
    "student_id,admission_number,full_name,submission_id,revision_number,photo_field,photo_filename,status",
  ];
  for (const r of rows) {
    lines.push(
      [
        escapeCsvCell(r.studentId),
        escapeCsvCell(r.admissionNumber),
        escapeCsvCell(r.fullName),
        escapeCsvCell(r.submissionId),
        String(r.revisionNumber),
        escapeCsvCell(r.photoField),
        escapeCsvCell(r.photoFileName),
        escapeCsvCell(r.status),
      ].join(",")
    );
  }
  return lines.join("\r\n");
}

export interface ExportPhotoEntry {
  fieldKey: string;
  mimeType: string;
  bytes: Buffer;
}

export interface ExportRecordInput {
  submissionId: string;
  revisionNumber: number;
  status: string;
  studentId: string | null;
  admissionNumber: string | null;
  fullName: string | null;
  className?: string | null;
  divisionName?: string | null;
  answers: Record<string, unknown>;
  photos: ExportPhotoEntry[];
}

export interface PackagedExportResult {
  workbookBuffer: Buffer;
  photoZipBuffer: Buffer;
  manifestCsv: string;
  rowCount: number;
  photoCount: number;
  columns: ExportColumnDef[];
}

export async function packageProductionExport(input: {
  batchName: string;
  columns: ExportColumnDef[];
  records: ExportRecordInput[];
}): Promise<PackagedExportResult> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Layersdeep";
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("Production_Export");

  const fixedHeaders: ExportColumnDef[] = [
    { key: "__student_id", header: "student_id" },
    { key: "__admission_number", header: "admission_number" },
    { key: "__full_name", header: "full_name" },
    { key: "__class", header: "class" },
    { key: "__division", header: "division" },
    { key: "__submission_id", header: "submission_id" },
    { key: "__revision_number", header: "revision_number" },
    { key: "__photo_filename", header: "photo_filename" },
  ];

  const allColumns = [...fixedHeaders, ...input.columns];
  sheet.addRow(allColumns.map((c) => c.header));

  const zip = new JSZip();
  const manifestRows: ManifestRow[] = [];
  let photoCount = 0;

  for (const rec of input.records) {
    const primaryPhoto = rec.photos[0] ?? null;
    const primaryPhotoName = primaryPhoto
      ? buildPhotoFileName(rec.studentId, rec.submissionId, primaryPhoto.mimeType)
      : "";

    const rowValues = allColumns.map((col) => {
      switch (col.key) {
        case "__student_id":
          return rec.studentId ?? "";
        case "__admission_number":
          return rec.admissionNumber ?? "";
        case "__full_name":
          return rec.fullName ?? String(rec.answers.fullName ?? "");
        case "__class":
          return rec.className ?? String(rec.answers.className ?? "");
        case "__division":
          return rec.divisionName ?? String(rec.answers.divisionName ?? "");
        case "__submission_id":
          return rec.submissionId;
        case "__revision_number":
          return rec.revisionNumber;
        case "__photo_filename":
          return primaryPhotoName;
        default: {
          const val = rec.answers[col.key];
          if (val === null || val === undefined) return "";
          if (typeof val === "boolean") return val ? "Yes" : "No";
          return String(val);
        }
      }
    });
    sheet.addRow(rowValues);

    if (rec.photos.length === 0) {
      manifestRows.push({
        studentId: rec.studentId ?? "",
        admissionNumber: rec.admissionNumber ?? "",
        fullName: rec.fullName ?? String(rec.answers.fullName ?? ""),
        submissionId: rec.submissionId,
        revisionNumber: rec.revisionNumber,
        photoField: "",
        photoFileName: "",
        status: rec.status,
      });
    } else {
      rec.photos.forEach((photo, idx) => {
        const fileName =
          idx === 0
            ? primaryPhotoName
            : buildPhotoFileName(
                rec.studentId ? `${rec.studentId}_${idx + 1}` : null,
                `${rec.submissionId}_${idx + 1}`,
                photo.mimeType
              );
        zip.file(fileName, photo.bytes);
        photoCount++;
        manifestRows.push({
          studentId: rec.studentId ?? "",
          admissionNumber: rec.admissionNumber ?? "",
          fullName: rec.fullName ?? String(rec.answers.fullName ?? ""),
          submissionId: rec.submissionId,
          revisionNumber: rec.revisionNumber,
          photoField: photo.fieldKey,
          photoFileName: fileName,
          status: rec.status,
        });
      });
    }
  }

  const manifestCsv = buildManifestCsv(manifestRows);
  zip.file("manifest.csv", manifestCsv);

  const rawWorkbook = await workbook.xlsx.writeBuffer();
  const workbookBuffer = Buffer.from(rawWorkbook);
  const photoZipBuffer = await zip.generateAsync({ type: "nodebuffer" });

  return {
    workbookBuffer,
    photoZipBuffer,
    manifestCsv,
    rowCount: input.records.length,
    photoCount,
    columns: allColumns,
  };
}

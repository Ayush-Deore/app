import { performance } from "perf_hooks";
import { reconcileImportRows } from "../src/lib/imports/reconcile";
import {
  buildExportColumns,
  ExportRecordInput,
  packageProductionExport,
} from "../src/lib/exports/packager";
import type { FormFieldDefinition } from "../src/lib/forms/schema";

const RECORD_COUNT = 10_000;

async function main() {
  console.log(`Starting synthetic ${RECORD_COUNT.toLocaleString()}-record benchmark...`);

  // 1. Import Reconciliation Benchmark (10,000 rows against 5,000 existing)
  const existing = Array.from({ length: 5_000 }, (_, i) => ({
    id: `stu-${i + 1}`,
    admissionNumber: `ADM-${String(i + 1).padStart(5, "0")}`,
    fullName: `Synthetic Student ${i + 1}`,
    dateOfBirth: new Date("2014-05-01T00:00:00.000Z"),
    gender: i % 2 === 0 ? "M" : "F",
    guardianName: `Guardian ${i + 1}`,
    guardianPhone: `90000${String(i).padStart(5, "0")}`,
    guardianEmail: null,
    bloodGroup: "O+",
    address: null,
    isVerified: i % 10 === 0,
    verifiedFields: [],
    enrollment: {
      className: String((i % 10) + 1),
      divisionName: "A",
      sectionName: null,
      rollNumber: String(i + 1),
    },
  }));

  const incoming = Array.from({ length: RECORD_COUNT }, (_, i) => ({
    rowNumber: i + 2,
    raw: {
      AdmNo: `ADM-${String(i + 1).padStart(5, "0")}`,
      Name: i % 20 === 0 ? `Updated Student ${i + 1}` : `Synthetic Student ${i + 1}`,
      Class: String((i % 10) + 1),
      Div: "A",
    },
  }));

  const t0 = performance.now();
  const reconciled = reconcileImportRows(
    incoming,
    {
      admissionNumber: "AdmNo",
      fullName: "Name",
      className: "Class",
      divisionName: "Div",
    },
    existing
  );
  const t1 = performance.now();

  console.log(
    `[Import Reconciliation] ${reconciled.length} rows in ${(t1 - t0).toFixed(1)} ms`
  );

  // 2. Production Export Packaging Benchmark (10,000 rows + synthetic JPEGs)
  const fields: FormFieldDefinition[] = [
    {
      key: "fullName",
      label: "Student Name",
      type: "text",
      required: true,
      manufacturerLocked: true,
      visible: true,
      order: 0,
      exportMapping: "STUDENT_NAME",
    },
    {
      key: "bloodGroup",
      label: "Blood Group",
      type: "text",
      required: false,
      manufacturerLocked: false,
      visible: true,
      order: 1,
      exportMapping: "BLOOD_GROUP",
    },
  ];
  const columns = buildExportColumns(fields);
  const tinyJpeg = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  ]);

  const records: ExportRecordInput[] = Array.from(
    { length: RECORD_COUNT },
    (_, i) => ({
      submissionId: `sub-${i + 1}`,
      revisionNumber: 1,
      status: "PRODUCTION_LOCKED",
      studentId: `stu-${i + 1}`,
      admissionNumber: `ADM-${String(i + 1).padStart(5, "0")}`,
      fullName: `Synthetic Student ${i + 1}`,
      className: String((i % 10) + 1),
      divisionName: "A",
      answers: {
        fullName: `Synthetic Student ${i + 1}`,
        bloodGroup: "O+",
      },
      photos: [
        { fieldKey: "studentPhoto", mimeType: "image/jpeg", bytes: tinyJpeg },
      ],
    })
  );

  const t2 = performance.now();
  const packaged = await packageProductionExport({
    batchName: "Benchmark-10k",
    columns,
    records,
  });
  const t3 = performance.now();

  console.log(
    `[Production Export] ${packaged.rowCount} rows & ${packaged.photoCount} photos packaged in ${(t3 - t2).toFixed(1)} ms`
  );
  console.log(
    `[Artifact Sizes] xlsx=${(packaged.workbookBuffer.byteLength / 1024).toFixed(1)} KB, zip=${(packaged.photoZipBuffer.byteLength / 1024).toFixed(1)} KB`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

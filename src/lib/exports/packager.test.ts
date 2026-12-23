import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { SubmissionStatus } from "@prisma/client";
import type { FormFieldDefinition } from "@/lib/forms/schema";
import {
  BatchEligibilityError,
  buildExportColumns,
  buildManifestCsv,
  buildPhotoFileName,
  packageProductionExport,
  validateBatchEligibility,
} from "@/lib/exports/packager";

const fields: FormFieldDefinition[] = [
  {
    key: "fullName",
    label: "Full Name",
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
    type: "dropdown",
    required: false,
    manufacturerLocked: false,
    visible: true,
    order: 1,
    exportMapping: "BLOOD_GROUP",
    options: ["A+", "O+"],
  },
  {
    key: "studentPhoto",
    label: "Photo",
    type: "image",
    required: true,
    manufacturerLocked: true,
    visible: true,
    order: 2,
  },
];

describe("production batch eligibility (Scenario #7)", () => {
  it("allows only unbatched MANUFACTURER_APPROVED submissions", () => {
    expect(() =>
      validateBatchEligibility([
        {
          id: "sub-1",
          status: SubmissionStatus.MANUFACTURER_APPROVED,
          alreadyBatched: false,
        },
      ])
    ).not.toThrow();

    expect(() =>
      validateBatchEligibility([
        {
          id: "sub-2",
          status: SubmissionStatus.MANUFACTURER_REVIEW,
          alreadyBatched: false,
        },
      ])
    ).toThrow(BatchEligibilityError);

    expect(() =>
      validateBatchEligibility([
        {
          id: "sub-3",
          status: SubmissionStatus.MANUFACTURER_APPROVED,
          alreadyBatched: true,
        },
      ])
    ).toThrow(BatchEligibilityError);
  });
});

describe("manufacturer-controlled export packager (Scenario #8)", () => {
  it("respects manufacturer-controlled column order and excludes image fields", () => {
    const defaultCols = buildExportColumns(fields);
    expect(defaultCols.map((c) => c.header)).toEqual([
      "STUDENT_NAME",
      "BLOOD_GROUP",
    ]);

    const customCols = buildExportColumns(fields, ["bloodGroup", "fullName"]);
    expect(customCols.map((c) => c.header)).toEqual([
      "BLOOD_GROUP",
      "STUDENT_NAME",
    ]);
  });

  it("uses <studentId>.<ext> photo naming with submissionId fallback", () => {
    expect(buildPhotoFileName("stu_123", "sub_999", "image/jpeg")).toBe(
      "stu_123.jpg"
    );
    expect(buildPhotoFileName(null, "sub_999", "image/png")).toBe(
      "sub_999.png"
    );
  });

  it("packages aligned Excel workbook, photo ZIP, and manifest.csv", async () => {
    const cols = buildExportColumns(fields, ["fullName", "bloodGroup"]);
    const fakePhoto = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const packaged = await packageProductionExport({
      batchName: "Batch 1",
      columns: cols,
      records: [
        {
          submissionId: "sub-1",
          revisionNumber: 2,
          status: "PRODUCTION_LOCKED",
          studentId: "stu-1",
          admissionNumber: "ADM-101",
          fullName: "Aarav Sharma",
          className: "5",
          divisionName: "A",
          answers: { fullName: "Aarav Sharma", bloodGroup: "O+" },
          photos: [
            { fieldKey: "studentPhoto", mimeType: "image/jpeg", bytes: fakePhoto },
          ],
        },
      ],
    });

    expect(packaged.rowCount).toBe(1);
    expect(packaged.photoCount).toBe(1);
    expect(packaged.manifestCsv).toContain("stu-1.jpg");

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(
      packaged.workbookBuffer as unknown as Parameters<typeof wb.xlsx.load>[0]
    );
    const sheet = wb.getWorksheet("Production_Export");
    expect(sheet?.rowCount).toBe(2);
    expect(sheet?.getRow(2).getCell(8).value).toBe("stu-1.jpg");

    const zip = await JSZip.loadAsync(packaged.photoZipBuffer);
    expect(Object.keys(zip.files)).toContain("stu-1.jpg");
    expect(Object.keys(zip.files)).toContain("manifest.csv");
  });

  it("escapes CSV cells in manifest properly", () => {
    const csv = buildManifestCsv([
      {
        studentId: "stu-1",
        admissionNumber: "ADM-1",
        fullName: "Sharma, Aarav",
        submissionId: "sub-1",
        revisionNumber: 1,
        photoField: "studentPhoto",
        photoFileName: "stu-1.jpg",
        status: "PRODUCTION_LOCKED",
      },
    ]);
    expect(csv).toContain('"Sharma, Aarav"');
  });
});

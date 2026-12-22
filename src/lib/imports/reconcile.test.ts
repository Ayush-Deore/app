import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { ReconciliationStatus } from "@prisma/client";
import {
  detectColumnMapping,
  parseCsvText,
  parseSpreadsheetBuffer,
} from "@/lib/imports/parser";
import {
  buildImportErrorsCsv,
  ExistingStudentSnapshot,
  reconcileImportRows,
} from "@/lib/imports/reconcile";

describe("import parser & reconciliation", () => {
  it("auto-detects common ERP CSV headers and parses quoted fields", () => {
    const csv = [
      "Adm No,Student Name,DOB,Class,Division,Guardian Email",
      'ADM-101,"Sharma, Aarav",2014-05-12,5,A,parent1@example.com',
    ].join("\n");

    const parsed = parseCsvText(csv);
    expect(parsed.headers).toHaveLength(6);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].raw["Student Name"]).toBe("Sharma, Aarav");

    const mapping = detectColumnMapping(parsed.headers);
    expect(mapping.admissionNumber).toBe("Adm No");
    expect(mapping.fullName).toBe("Student Name");
    expect(mapping.dateOfBirth).toBe("DOB");
    expect(mapping.className).toBe("Class");
    expect(mapping.divisionName).toBe("Division");
    expect(mapping.guardianEmail).toBe("Guardian Email");
  });

  it("classifies additions, unchanged, changed, conflict (verified), and invalid rows", () => {
    const existing: ExistingStudentSnapshot[] = [
      {
        id: "stu-1",
        admissionNumber: "ADM-001",
        fullName: "Aarav Sharma",
        dateOfBirth: new Date("2014-05-12T00:00:00.000Z"),
        gender: "M",
        guardianName: "Raj Sharma",
        guardianPhone: "9999999999",
        guardianEmail: null,
        bloodGroup: "O+",
        address: null,
        isVerified: false,
        verifiedFields: ["fullName"],
        enrollment: {
          className: "5",
          divisionName: "A",
          sectionName: null,
          rollNumber: "1",
        },
      },
      {
        id: "stu-2",
        admissionNumber: "ADM-002",
        fullName: "Diya Patel",
        dateOfBirth: null,
        gender: null,
        guardianName: null,
        guardianPhone: null,
        guardianEmail: null,
        bloodGroup: null,
        address: null,
        isVerified: false,
        verifiedFields: [],
        enrollment: {
          className: "5",
          divisionName: "A",
          sectionName: null,
          rollNumber: "2",
        },
      },
      {
        id: "stu-3",
        admissionNumber: "ADM-003",
        fullName: "Rohan Mehta",
        dateOfBirth: null,
        gender: null,
        guardianName: null,
        guardianPhone: null,
        guardianEmail: null,
        bloodGroup: null,
        address: null,
        isVerified: false,
        verifiedFields: [],
        enrollment: {
          className: "5",
          divisionName: "A",
          sectionName: null,
          rollNumber: "3",
        },
      },
    ];

    const mapping = {
      admissionNumber: "adm",
      fullName: "name",
      className: "class",
      guardianEmail: "email",
    };

    const rows = [
      // 1. Unchanged
      {
        rowNumber: 2,
        raw: { adm: "ADM-002", name: "Diya Patel", class: "5", email: "" },
      },
      // 2. Changed (unverified field 'class' changed)
      {
        rowNumber: 3,
        raw: { adm: "ADM-003", name: "Rohan Mehta", class: "6", email: "" },
      },
      // 3. Duplicate admission number in file -> INVALID
      {
        rowNumber: 4,
        raw: { adm: "ADM-002", name: "Diya Patel", class: "5", email: "" },
      },
      // 4. Addition
      {
        rowNumber: 5,
        raw: { adm: "ADM-999", name: "Kabir Verma", class: "4", email: "" },
      },
      // 5. Invalid (missing name + bad email)
      {
        rowNumber: 6,
        raw: { adm: "ADM-888", name: "", class: "4", email: "not-an-email" },
      },
    ];

    const results = reconcileImportRows(rows, mapping, existing);
    expect(results[0].reconciliationStatus).toBe(
      ReconciliationStatus.UNCHANGED
    );
    expect(results[1].reconciliationStatus).toBe(
      ReconciliationStatus.CHANGED
    );
    expect(results[2].reconciliationStatus).toBe(
      ReconciliationStatus.INVALID
    );
    expect(results[3].reconciliationStatus).toBe(
      ReconciliationStatus.VALID_NEW
    );
    expect(results[4].reconciliationStatus).toBe(ReconciliationStatus.INVALID);
    expect(results[4].validationErrors.length).toBeGreaterThanOrEqual(2);
  });

  it("marks verified field changes as CONFLICT and never overwrites silently", () => {
    const existing: ExistingStudentSnapshot[] = [
      {
        id: "stu-1",
        admissionNumber: "ADM-001",
        fullName: "Aarav Sharma",
        dateOfBirth: null,
        gender: null,
        guardianName: null,
        guardianPhone: null,
        guardianEmail: null,
        bloodGroup: null,
        address: null,
        isVerified: false,
        verifiedFields: ["fullName"],
        enrollment: null,
      },
    ];
    const results = reconcileImportRows(
      [{ rowNumber: 2, raw: { adm: "ADM-001", name: "Aarav S." } }],
      { admissionNumber: "adm", fullName: "name" },
      existing
    );
    expect(results[0].reconciliationStatus).toBe(
      ReconciliationStatus.CONFLICT
    );
    expect(results[0].diffSummary[0].isVerifiedField).toBe(true);
  });

  it("builds downloadable error CSV with row numbers and reasons", () => {
    const csv = buildImportErrorsCsv([
      {
        rowNumber: 4,
        validationErrors: ["fullName is required"],
        rawData: { adm: "123" },
      },
    ]);
    expect(csv).toContain("row_number,errors,raw_json");
    expect(csv).toContain("4,fullName is required");
  });

  it("parses an .xlsx workbook buffer via exceljs", async () => {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Students");
    sheet.addRow(["Adm No", "Student Name", "Class"]);
    sheet.addRow(["ADM-501", "Neha Kulkarni", "7"]);
    const out = await wb.xlsx.writeBuffer();
    const buffer = Buffer.from(out);

    const parsed = await parseSpreadsheetBuffer(buffer, "students.xlsx");
    expect(parsed.fileType).toBe("XLSX");
    expect(parsed.headers).toEqual(["Adm No", "Student Name", "Class"]);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].raw["Student Name"]).toBe("Neha Kulkarni");
  });
});

import ExcelJS from "exceljs";

export const CANONICAL_IMPORT_FIELDS = [
  "admissionNumber",
  "fullName",
  "dateOfBirth",
  "gender",
  "guardianName",
  "guardianPhone",
  "guardianEmail",
  "bloodGroup",
  "address",
  "className",
  "divisionName",
  "sectionName",
  "rollNumber",
] as const;

export type CanonicalImportField = (typeof CANONICAL_IMPORT_FIELDS)[number];
export type ColumnMapping = Partial<Record<CanonicalImportField, string>>;

export interface ParsedRow {
  rowNumber: number;
  raw: Record<string, string>;
}

export interface ParsedSpreadsheet {
  fileType: "CSV" | "XLSX";
  headers: string[];
  rows: ParsedRow[];
}

const HEADER_ALIASES: Record<CanonicalImportField, string[]> = {
  admissionNumber: [
    "admissionnumber",
    "admissionno",
    "admno",
    "admid",
    "studentid",
    "regno",
    "grno",
  ],
  fullName: ["fullname", "studentname", "name", "firstname"],
  dateOfBirth: ["dateofbirth", "dob", "birthdate"],
  gender: ["gender", "sex"],
  guardianName: [
    "guardianname",
    "parentname",
    "fathername",
    "mothername",
    "guardian",
  ],
  guardianPhone: [
    "guardianphone",
    "parentphone",
    "phone",
    "mobileno",
    "mobile",
    "contactno",
  ],
  guardianEmail: ["guardianemail", "parentemail", "email"],
  bloodGroup: ["bloodgroup", "blood"],
  address: ["address", "residentialaddress"],
  className: ["classname", "class", "grade", "std", "standard"],
  divisionName: ["divisionname", "division", "div"],
  sectionName: ["sectionname", "section", "sec"],
  rollNumber: ["rollnumber", "rollno", "roll"],
};

function normalizeHeaderKey(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function detectColumnMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  const normalizedToHeader = new Map<string, string>();
  for (const h of headers) {
    const key = normalizeHeaderKey(h);
    if (key && !normalizedToHeader.has(key)) {
      normalizedToHeader.set(key, h);
    }
  }

  for (const field of CANONICAL_IMPORT_FIELDS) {
    for (const alias of HEADER_ALIASES[field]) {
      const matched = normalizedToHeader.get(alias);
      if (matched) {
        mapping[field] = matched;
        break;
      }
    }
  }
  return mapping;
}

export function parseCsvText(text: string): ParsedSpreadsheet {
  const records: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const clean = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(field.trim());
      field = "";
      if (row.some((c) => c !== "")) {
        records.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c !== "")) {
      records.push(row);
    }
  }

  if (records.length === 0) {
    return { fileType: "CSV", headers: [], rows: [] };
  }

  const headers = records[0].map((h, idx) => h || `Column_${idx + 1}`);
  const rows: ParsedRow[] = [];
  for (let r = 1; r < records.length; r++) {
    const values = records[r];
    const raw: Record<string, string> = {};
    headers.forEach((h, idx) => {
      raw[h] = (values[idx] ?? "").trim();
    });
    rows.push({ rowNumber: r + 1, raw });
  }

  return { fileType: "CSV", headers, rows };
}

function cellToString(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "object") {
    if ("text" in value && typeof value.text === "string") {
      return value.text.trim();
    }
    if ("result" in value && value.result !== undefined) {
      return String(value.result).trim();
    }
  }
  return String(value).trim();
}

export async function parseSpreadsheetBuffer(
  buffer: Buffer,
  fileName: string
): Promise<ParsedSpreadsheet> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".csv")) {
    return parseCsvText(buffer.toString("utf-8"));
  }
  if (!lower.endsWith(".xlsx")) {
    throw new Error("Only .csv and .xlsx files are supported");
  }

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(
    buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]
  );
  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.rowCount === 0) {
    return { fileType: "XLSX", headers: [], rows: [] };
  }

  const headerRow = sheet.getRow(1);
  const headers: string[] = [];
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    headers[colNumber - 1] = cellToString(cell.value) || `Column_${colNumber}`;
  });

  const cleanHeaders = headers.map((h, i) => h || `Column_${i + 1}`);
  const rows: ParsedRow[] = [];

  for (let r = 2; r <= sheet.rowCount; r++) {
    const sheetRow = sheet.getRow(r);
    const raw: Record<string, string> = {};
    let hasAnyValue = false;
    cleanHeaders.forEach((h, idx) => {
      const val = cellToString(sheetRow.getCell(idx + 1).value);
      if (val !== "") hasAnyValue = true;
      raw[h] = val;
    });
    if (hasAnyValue) {
      rows.push({ rowNumber: r, raw });
    }
  }

  return { fileType: "XLSX", headers: cleanHeaders, rows };
}


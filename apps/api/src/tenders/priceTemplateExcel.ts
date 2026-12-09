// Reads the carrier express workbook into the shared price model.
// It accepts .xlsx input only and never evaluates formulas from the upload.

import {
  bandBoundsOf,
  type PriceTemplate,
  type PriceTemplateBand,
  parseMinorUnits,
  priceTemplateSchema,
} from "@freight-desk/shared";
import ExcelJS from "exceljs";

const FIRST_BAND_ROW = 14;
const LAST_BAND_ROW = 31;
const ADDITIONAL_FEE_ROW = 37;
const RATE_COLUMN = { economy: 3, express: 4 } as const;
const PICKUP_COLUMN = 8;
type ExcelWorkbookInput = Parameters<ExcelJS.Workbook["xlsx"]["load"]>[0];
export type PriceTemplateWorkbookInput = ExcelWorkbookInput;

export class PriceTemplateWorkbookError extends Error {}

// The most one price may be, in minor units (1,000,000.00): a larger number is a typing mistake.
const MAX_PRICE_MINOR = 100_000_000;

// Loads an uploaded .xlsx; a file that is not one gives a message the user can act on.
export async function loadWorkbook(
  input: ExcelWorkbookInput,
): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(input);
  } catch {
    throw new PriceTemplateWorkbookError(
      "The file could not be read as an .xlsx workbook.",
    );
  }
  return workbook;
}

export async function parsePriceTemplateWorkbook(
  input: ExcelWorkbookInput,
  fallbackVendorName = "Unnamed carrier",
  currency = "DKK",
): Promise<PriceTemplate> {
  const workbook = await loadWorkbook(input);
  const countries = workbook.worksheets
    .map((sheet) => parseCountrySheet(sheet))
    .filter(
      (country): country is NonNullable<typeof country> => country !== null,
    );
  if (countries.length === 0) {
    throw new PriceTemplateWorkbookError("No DK country sheets were found.");
  }
  const vendorName = readVendorName(workbook) ?? fallbackVendorName;
  const parsed = priceTemplateSchema.safeParse({
    vendorName,
    currency,
    countries,
  });
  if (!parsed.success) {
    throw new PriceTemplateWorkbookError(
      parsed.error.issues[0]?.message ?? "The price template is invalid.",
    );
  }
  return parsed.data;
}

function parseCountrySheet(
  sheet: ExcelJS.Worksheet,
): PriceTemplate["countries"][number] | null {
  const match = /^DK-([A-Z]{2})$/.exec(sheet.name.trim().toUpperCase());
  if (!match) return null;
  const bands = [];
  for (let row = FIRST_BAND_ROW; row <= LAST_BAND_ROW; row += 1) {
    bands.push(readBand(sheet, row));
  }
  return {
    countryCode: match[1],
    bands,
    additionalFees: readAdditionalFees(sheet),
  };
}

function readBand(sheet: ExcelJS.Worksheet, row: number): PriceTemplateBand {
  const label = text(sheet.getCell(row, 2).value);
  const bounds = parseBandBounds(label);
  const economyMinor = readMoney(sheet, row, RATE_COLUMN.economy, label);
  const expressMinor = readMoney(sheet, row, RATE_COLUMN.express, label);
  return {
    label,
    fromKg: bounds.fromKg,
    toKg: bounds.toKg,
    economyMinor,
    expressMinor,
    pickupMinor: readOptionalMoney(sheet, row, PICKUP_COLUMN, label),
  };
}

function readOptionalMoney(
  sheet: ExcelJS.Worksheet,
  row: number,
  column: number,
  label: string,
): number | null {
  const value = primitive(sheet.getCell(row, column).value);
  if (value === null || String(value).trim() === "") return null;
  const amount = parseMinorUnits(value);
  if (amount === null) {
    throw new PriceTemplateWorkbookError(
      `${sheet.name} pickup price for ${label} is not a number.`,
    );
  }
  return amount;
}

function readMoney(
  sheet: ExcelJS.Worksheet,
  row: number,
  column: number,
  label: string,
): number {
  const value = primitive(sheet.getCell(row, column).value);
  const amount = parseMinorUnits(value);
  if (amount === null) {
    throw new PriceTemplateWorkbookError(
      `Missing ${sheet.name} rate for ${label}.`,
    );
  }
  if (amount > MAX_PRICE_MINOR) {
    throw new PriceTemplateWorkbookError(
      `${sheet.name} rate for ${label} is unreasonably large.`,
    );
  }
  return amount;
}

function readAdditionalFees(
  sheet: ExcelJS.Worksheet,
): { name: string; amountMinor: number }[] {
  const fees: { name: string; amountMinor: number }[] = [];
  for (let row = ADDITIONAL_FEE_ROW; row <= sheet.rowCount; row += 1) {
    const name = text(sheet.getCell(row, 2).value);
    if (!name) continue;
    const amount = parseMinorUnits(primitive(sheet.getCell(row, 5).value));
    if (amount !== null) fees.push({ name, amountMinor: amount });
  }
  return fees;
}

function readVendorName(workbook: ExcelJS.Workbook): string | null {
  const sheet = workbook.getWorksheet("Total cost");
  if (!sheet) return null;
  const name = text(sheet.getCell(7, 3).value);
  return name || null;
}

export function parseBandBounds(label: string): {
  fromKg: number;
  toKg: number | null;
} {
  const bounds = bandBoundsOf(label);
  if (!bounds) {
    throw new PriceTemplateWorkbookError(`Invalid weight band: ${label}.`);
  }
  return bounds;
}

function primitive(value: unknown): string | number | boolean | Date | null {
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    value instanceof Date
  ) {
    return value;
  }
  return null;
}

function text(value: unknown): string {
  const raw = primitive(value);
  return raw === null ? "" : String(raw).trim();
}

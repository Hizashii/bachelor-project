// Reads a filled-in S&A "Prisskabelon - Import Sea" workbook (any country) into plain rows.
// Columns are found by their header text, so all the country templates read the same way.
// Formulas are never evaluated: only the values stored in the file are used.

import {
  COUNTRY_CODES,
  detectSeaCountry,
  SEA_LIMITS,
  SEA_MAX_LANES,
} from "@freight-desk/shared";
import ExcelJS from "exceljs";

export class SeaTemplateError extends Error {}

export type SeaTemplateInput = Parameters<ExcelJS.Workbook["xlsx"]["load"]>[0];

const GROUP_ROW = 13;
const HEADER_ROW = 14;
const FIRST_DATA_ROW = 15;
const MAX_BLANK_ROWS = 25;

export type SeaTemplateRow = {
  row: number;
  // From the Country column of the row, or from its port name; null when neither is known.
  countryCode: string | null;
  city: string;
  quantities: { dc20: number; dc40: number; hc40: number; lclCbm: number };
  usdCents: {
    dc20: number | null;
    dc40: number | null;
    hc40: number | null;
    lcl: number | null;
  };
  charges: Record<ChargeKey, number>;
};

export type SeaTemplate = {
  countryCode: string | null;
  vendorName: string;
  carrierName: string;
  departureFrequency: string;
  transitTime: string;
  rows: SeaTemplateRow[];
};

type ChargeKey =
  | "terminalPerCbm"
  | "tadPer20ft"
  | "terminalPerContainer"
  | "blFee"
  | "customs"
  | "deliveryPerCbm"
  | "deliveryPerContainer";
type UnitKey = "dc20" | "dc40" | "hc40" | "lcl";
type Column =
  | { kind: "qty"; key: UnitKey }
  | { kind: "usd"; key: UnitKey }
  | { kind: "charge"; key: ChargeKey }
  | { kind: "text"; key: "carrier" | "frequency" | "transit" };

const squash = (value: string) => value.toLowerCase().replace(/\s+/g, "");

const COUNTRY_BY_NAME = new Map(
  COUNTRY_CODES.map((code) => [
    squash(new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code),
    code,
  ]),
);

// The Country column holds a name such as "China"; a port from S&A's lists also tells the country.
function rowCountry(name: string, city: string): string | null {
  const wanted = squash(name);
  // "Indian" in a template still means India: fall back to the longest country name it starts with.
  const prefix = [...COUNTRY_BY_NAME.keys()]
    .filter((known) => wanted.startsWith(known))
    .sort((a, b) => b.length - a.length)[0];
  const code = COUNTRY_BY_NAME.get(wanted) ?? COUNTRY_BY_NAME.get(prefix ?? "");
  return code ?? detectSeaCountry([city]);
}

function plain(cell: ExcelJS.Cell): string | number | null {
  const value = cell.value;
  if (value === null || value === undefined) return null;
  if (typeof value === "number" || typeof value === "string") return value;
  if (typeof value === "object" && "result" in value) {
    const result = value.result;
    return typeof result === "number" || typeof result === "string"
      ? result
      : null;
  }
  if (typeof value === "object" && "richText" in value) {
    return value.richText.map((part) => part.text).join("");
  }
  return null;
}

const text = (cell: ExcelJS.Cell) => String(plain(cell) ?? "").trim();

function unitKey(header: string): UnitKey | null {
  const name = squash(header);
  if (name.includes("lcl")) return "lcl";
  if (name.includes("hc") && !name.includes("dc")) return "hc40";
  if (name.includes("40")) return "dc40";
  if (name.includes("20")) return "dc20";
  return null;
}

function chargeKey(header: string): ChargeKey | null {
  const name = squash(header);
  if (name.includes("tad")) return "tadPer20ft";
  if (name.startsWith("terminalfee")) {
    return name.includes("percbm") ? "terminalPerCbm" : "terminalPerContainer";
  }
  if (name.startsWith("b/l")) return "blFee";
  if (name.startsWith("customs")) return "customs";
  if (name.startsWith("deliverytok")) {
    return name.includes("percbm") ? "deliveryPerCbm" : "deliveryPerContainer";
  }
  return null;
}

function columnFor(group: string, header: string): Column | null {
  const name = squash(group);
  if (name.includes("quantity")) {
    const key = unitKey(header);
    return key ? { kind: "qty", key } : null;
  }
  if (name.includes("pricepertype")) {
    const key = unitKey(header);
    return key ? { kind: "usd", key } : null;
  }
  if (name.includes("localanddestination")) {
    const key = chargeKey(header);
    return key ? { kind: "charge", key } : null;
  }
  if (name.includes("shippingdetails")) {
    const wanted = squash(header);
    if (wanted.includes("carrier")) return { kind: "text", key: "carrier" };
    if (wanted.includes("frequency")) return { kind: "text", key: "frequency" };
    if (wanted.includes("transit")) return { kind: "text", key: "transit" };
  }
  return null;
}

function mapColumns(sheet: ExcelJS.Worksheet): Map<number, Column> {
  const columns = new Map<number, Column>();
  const header = sheet.getRow(HEADER_ROW);
  header.eachCell((cell, index) => {
    const found = columnFor(
      text(sheet.getRow(GROUP_ROW).getCell(index)),
      text(cell),
    );
    if (found) columns.set(index, found);
  });
  const kinds = new Set([...columns.values()].map((column) => column.kind));
  if (!kinds.has("usd") || !kinds.has("charge")) {
    throw new SeaTemplateError(
      "This does not look like an S&A Import Sea price template.",
    );
  }
  return columns;
}

const NOT_A_PRICE = new Set(["", "-", "–", "n/a", "na", "none", "null"]);

// Typed numbers come in many styles: 1250.5, 1,250.50, 1.250,50, "USD 1 250", "$99".
// Three digits after the only separator is a thousands separator, as prices have two decimals.
function typedNumber(raw: string): number {
  const text = raw
    .toLowerCase()
    .replace(/[\s\u00a0]|usd|dkk|eur|kr\.?|[$€]/g, "");
  if (NOT_A_PRICE.has(text)) return 0;
  if (/^\d{1,3}(\.\d{3})+$/.test(text)) return Number(text.replace(/\./g, ""));
  if (/^\d{1,3}(,\d{3})+$/.test(text)) return Number(text.replace(/,/g, ""));
  const decimalIsComma = text.lastIndexOf(",") > text.lastIndexOf(".");
  return Number(
    decimalIsComma
      ? text.replace(/\./g, "").replace(",", ".")
      : text.replace(/,/g, ""),
  );
}

function toNumber(
  raw: string | number | null,
  where: string,
  max: number,
): number {
  if (raw === null || raw === "") return 0;
  const value = typeof raw === "number" ? raw : typedNumber(raw);
  if (!Number.isFinite(value) || value < 0) {
    throw new SeaTemplateError(`${where} is not a valid number.`);
  }
  if (value > max) {
    throw new SeaTemplateError(`${where} is larger than the platform accepts.`);
  }
  return value;
}

function readRow(
  sheet: ExcelJS.Worksheet,
  rowNumber: number,
  columns: Map<number, Column>,
): SeaTemplateRow & { texts: Record<string, string> } {
  const row = sheet.getRow(rowNumber);
  if (text(row.getCell(2)).length > SEA_LIMITS.cityLength) {
    throw new SeaTemplateError(
      `Row ${rowNumber}: the port name is longer than ${SEA_LIMITS.cityLength} characters.`,
    );
  }
  const result = {
    row: rowNumber,
    countryCode: rowCountry(text(row.getCell(3)), text(row.getCell(2))),
    city: text(row.getCell(2)),
    quantities: { dc20: 0, dc40: 0, hc40: 0, lclCbm: 0 },
    usdCents: { dc20: null, dc40: null, hc40: null, lcl: null },
    charges: {
      terminalPerCbm: 0,
      tadPer20ft: 0,
      terminalPerContainer: 0,
      blFee: 0,
      customs: 0,
      deliveryPerCbm: 0,
      deliveryPerContainer: 0,
    },
    texts: {} as Record<string, string>,
  } as SeaTemplateRow & { texts: Record<string, string> };
  for (const [index, column] of columns) {
    const cell = row.getCell(index);
    const where = `Row ${rowNumber}, column ${cell.address.replace(/\d+/g, "")}`;
    if (column.kind === "text") {
      result.texts[column.key] = text(cell);
    } else if (column.kind === "qty") {
      const units = Math.round(
        toNumber(plain(cell), where, SEA_LIMITS.quantity),
      );
      if (column.key === "lcl") result.quantities.lclCbm = units;
      else result.quantities[column.key] = units;
    } else if (column.kind === "usd") {
      const cents = Math.round(
        toNumber(plain(cell), where, SEA_LIMITS.usdCents / 100) * 100,
      );
      result.usdCents[column.key] = cents > 0 ? cents : null;
    } else {
      result.charges[column.key] = Math.round(
        toNumber(plain(cell), where, SEA_LIMITS.chargeOre / 100) * 100,
      );
    }
  }
  return result;
}

function readVendor(sheet: ExcelJS.Worksheet): string {
  for (let rowNumber = 1; rowNumber < GROUP_ROW; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    if (!squash(text(row.getCell(2))).startsWith("vendorname")) continue;
    for (let index = 3; index <= 12; index += 1) {
      const value = text(row.getCell(index));
      if (value) return value;
    }
  }
  return "";
}

export async function parseSeaTemplate(
  input: SeaTemplateInput,
): Promise<SeaTemplate> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(input);
  } catch {
    throw new SeaTemplateError(
      "The file could not be read as an .xlsx workbook.",
    );
  }
  const sheet = workbook.worksheets.find((candidate) => {
    try {
      mapColumns(candidate);
      return true;
    } catch {
      return false;
    }
  });
  if (!sheet) {
    throw new SeaTemplateError(
      "This does not look like an S&A Import Sea price template.",
    );
  }
  const columns = mapColumns(sheet);
  const rows: (SeaTemplateRow & { texts: Record<string, string> })[] = [];
  let blankRun = 0;
  for (let n = FIRST_DATA_ROW; blankRun < MAX_BLANK_ROWS; n += 1) {
    const name = text(sheet.getRow(n).getCell(2));
    if (squash(name) === "total") break;
    // A blank line between ports is skipped; a long empty stretch means the list has ended.
    blankRun = name ? 0 : blankRun + 1;
    if (!name) continue;
    if (rows.length === SEA_MAX_LANES) {
      throw new SeaTemplateError(
        `The template has more than ${SEA_MAX_LANES} port rows.`,
      );
    }
    rows.push(readRow(sheet, n, columns));
  }
  if (rows.length === 0) {
    throw new SeaTemplateError("The template has no port rows.");
  }
  const first = rows[0]?.texts ?? {};
  return {
    countryCode: detectSeaCountry(rows.map((row) => row.city)),
    vendorName: readVendor(sheet),
    carrierName: first.carrier ?? "",
    departureFrequency: first.frequency ?? "",
    transitTime: first.transit ?? "",
    rows: rows.map(({ texts: _texts, ...row }) => row),
  };
}

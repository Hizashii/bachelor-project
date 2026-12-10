// Writes the sea import comparison as a workbook in the layout of S&A's "Prisskabelon - Import
// Sea" files: one sheet per origin country, grouped column headings on row 13, column headings
// on row 14 and one row per lane and carrier from row 15. Values are written, not formulas, so
// the file always shows the numbers the system calculated.

import type { SeaLanePrice } from "@freight-desk/shared";
import ExcelJS from "exceljs";
import type { SeaComparison } from "./seaBids.ts";

const FIRST_ROW = 15;
const GROUPS: [string, string[]][] = [
  ["Lane", ["Port / city", "Country"]],
  ["Quantity 12 months", ["20' DC", "40' DC", "40' HC", "LCL (cbm)"]],
  [
    "Price per type of unit (USD)",
    ["20' DC (USD)", "40' DC (USD)", "40' HC (USD)", "LCL per cbm (USD)"],
  ],
  [
    "Local and destination charges (DKK)",
    [
      "Terminal fee (per cbm)",
      "TAD per container 20' equivalent unit",
      "Terminal fee (per container)",
      "B/L fee (per B/L)",
      "Customs clearance",
      "Delivery to importer (per cbm)",
      "Delivery to importer (per container)",
    ],
  ],
  ["Rate", ["Exchange rate DKK/USD"]],
  [
    "Total cost per unit (DKK)",
    ["20' DC (DKK)", "40' DC (DKK)", "40' HC (DKK)", "LCL per cbm (DKK)"],
  ],
  [
    "Total cost per type (DKK)",
    [
      "20' DC total",
      "40' DC total",
      "40' HC total",
      "LCL total",
      "Lane total (DKK)",
    ],
  ],
  [
    "Shipping details",
    ["Name of carrier", "Departure frequency", "Transit time"],
  ],
];

const UNIT_KEYS = ["dc20", "dc40", "hc40", "lcl"] as const;
const CHARGE_KEYS = [
  "terminalPerCbm",
  "tadPer20ft",
  "terminalPerContainer",
  "blFee",
  "customs",
  "deliveryPerCbm",
  "deliveryPerContainer",
] as const;

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

const major = (minor: number | null): number | null =>
  minor === null ? null : minor / 100;

export async function buildSeaWorkbook(input: {
  tenderName: string;
  comparison: SeaComparison;
}): Promise<Buffer> {
  const { comparison } = input;
  const workbook = new ExcelJS.Workbook();
  workbook.title = input.tenderName;
  const countries = [
    ...new Set(comparison.lanes.map((lane) => lane.countryCode)),
  ];
  for (const code of countries) {
    const country = countryNames.of(code) ?? code;
    const sheet = workbook.addWorksheet(sheetName(country));
    writeHeader(sheet, country, comparison.rateTenThousandths);
    let row = FIRST_ROW;
    for (const candidate of comparison.candidates) {
      let carrierTotal = 0;
      for (const lane of comparison.lanes.filter(
        (item) => item.countryCode === code,
      )) {
        const price = candidate.bid.lanes.find(
          (item) => item.laneId === lane.id,
        );
        const result = candidate.result.lanes.find(
          (item) => item.laneId === lane.id,
        );
        carrierTotal += result?.laneTotalOre ?? 0;
        sheet.getRow(row).values = [
          undefined,
          lane.city,
          country,
          lane.quantities.dc20,
          lane.quantities.dc40,
          lane.quantities.hc40,
          lane.quantities.lclCbm,
          ...UNIT_KEYS.map((key) => major(price?.usdCents[key] ?? null)),
          ...CHARGE_KEYS.map((key) => major(chargeOf(price, key))),
          comparison.rateTenThousandths / 10_000,
          ...UNIT_KEYS.map((key) => major(result?.perUnitOre[key] ?? null)),
          ...UNIT_KEYS.map((key) => major(result?.totalOre[key] ?? null)),
          major(result?.laneTotalOre ?? 0),
          candidate.carrierName,
          candidate.bid.departureFrequency,
          candidate.bid.transitTime,
        ];
        row += 1;
      }
      const totalRow = sheet.getRow(row);
      totalRow.getCell(2).value = `Total ${candidate.carrierName}`;
      totalRow.getCell(columnOf("Lane total (DKK)")).value =
        major(carrierTotal);
      totalRow.font = { bold: true };
      row += 1;
    }
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function chargeOf(
  price: SeaLanePrice | undefined,
  key: (typeof CHARGE_KEYS)[number],
): number | null {
  return price ? price.charges[key] : null;
}

function columnOf(header: string): number {
  const headers = GROUPS.flatMap(([, names]) => names);
  return headers.indexOf(header) + 2;
}

function writeHeader(
  sheet: ExcelJS.Worksheet,
  country: string,
  rateTenThousandths: number,
): void {
  sheet.getCell("B2").value = `Sea transportation - Import - ${country}`;
  sheet.getCell("B2").font = { bold: true, size: 14 };
  sheet.getCell("B4").value =
    "Totals are calculated by Freight Desk from the carrier prices and the exchange rate below.";
  sheet.getCell("B7").value = "Exchange rate DKK/USD:";
  sheet.getCell("D7").value = rateTenThousandths / 10_000;
  let column = 2;
  for (const [group, names] of GROUPS) {
    sheet.getCell(13, column).value = group;
    sheet.getCell(13, column).font = { bold: true };
    for (const name of names) {
      sheet.getCell(14, column).value = name;
      sheet.getCell(14, column).font = { bold: true };
      sheet.getColumn(column).width = Math.max(14, name.length + 2);
      column += 1;
    }
  }
}

// Sheet names are at most 31 characters and cannot contain these characters.
function sheetName(country: string): string {
  return country.replace(/[[\]:*?/\\]/g, " ").slice(0, 31);
}

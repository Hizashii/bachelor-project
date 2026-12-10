// Writes every row of a tender into one workbook people can edit in Excel:
// each carrier's prices, their extra fees and the shipment basis. A new file each time.

import type { BidVersion } from "@freight-desk/shared";
import ExcelJS from "exceljs";
import type { ShipmentBasis } from "./basis.ts";

const MINOR_PER_MAJOR = 100;
const BASIS_POINTS_PER_PERCENT = 100;
const money = (minor: number | null | undefined) =>
  minor == null ? null : minor / MINOR_PER_MAJOR;

export async function buildFullWorkbook(
  bids: readonly BidVersion[],
  basis: ShipmentBasis | null,
) {
  const workbook = new ExcelJS.Workbook();
  addPriceSheet(workbook, bids);
  addFeeSheet(workbook, bids);
  addBasisSheet(workbook, basis);
  return workbook.xlsx.writeBuffer();
}

function addSheet(
  workbook: ExcelJS.Workbook,
  name: string,
  header: string[],
  rows: (string | number | null)[][],
): void {
  const sheet = workbook.addWorksheet(name);
  sheet.addRow(header).font = { bold: true };
  for (const row of rows) sheet.addRow(row);
  sheet.columns.forEach((column) => {
    column.width = 18;
  });
}

function addPriceSheet(
  workbook: ExcelJS.Workbook,
  bids: readonly BidVersion[],
) {
  const rows = bids.flatMap((bid) =>
    (bid.priceTemplate?.countries ?? []).flatMap((country) =>
      country.bands.map((band) => [
        bid.priceTemplate?.vendorName ?? bid.carrierCompanyId,
        bid.versionNumber,
        country.countryCode,
        band.label,
        money(band.economyMinor),
        money(band.expressMinor),
        money(band.pickupMinor),
      ]),
    ),
  );
  addSheet(
    workbook,
    "Carrier prices",
    [
      "Carrier",
      "Version",
      "Country",
      "Weight band",
      "Economy",
      "Express",
      "Pickup",
    ],
    rows,
  );
}

function addFeeSheet(workbook: ExcelJS.Workbook, bids: readonly BidVersion[]) {
  const rows = bids.flatMap((bid) =>
    (bid.priceTemplate?.countries ?? []).flatMap((country) =>
      country.additionalFees.map((fee) => [
        bid.priceTemplate?.vendorName ?? bid.carrierCompanyId,
        country.countryCode,
        fee.name,
        money(fee.amountMinor),
      ]),
    ),
  );
  addSheet(
    workbook,
    "Additional fees",
    ["Carrier", "Country", "Fee", "Amount"],
    rows,
  );
}

// Imported files keep flat rows; rows typed on screen are grouped by country. Either is exported.
function basisRows(basis: ShipmentBasis | null) {
  if (!basis) return [];
  if (basis.rawShipments.length > 0) return basis.rawShipments;
  return basis.countries.flatMap((country) =>
    country.rows.map((row) => ({ ...row, countryCode: country.countryCode })),
  );
}

function addBasisSheet(
  workbook: ExcelJS.Workbook,
  basis: ShipmentBasis | null,
) {
  const rows = basisRows(basis).map((row) => [
    row.countryCode,
    row.label,
    row.numberOfShipments,
    row.economyShareBasisPoints / BASIS_POINTS_PER_PERCENT,
  ]);
  addSheet(
    workbook,
    "Shipment basis",
    ["Country", "Weight band", "Shipments", "% Economy"],
    rows,
  );
}

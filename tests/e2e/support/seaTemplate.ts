// Builds a filled-in "Prisskabelon - Import Sea" workbook in the layout S&A's templates use.

import ExcelJS from "exceljs";

type Port = { city: string; cells: Record<string, number | string> };

const GROUPS: [number, string][] = [
  ...[4, 5, 6].map((c): [number, string] => [c, "Quantity 12 months"]),
  ...[8, 9, 10, 11].map((c): [number, string] => [
    c,
    "Price per type of unit (USD)",
  ]),
  ...[13, 14, 15, 16, 17, 18, 19].map((c): [number, string] => [
    c,
    "Costs per unit (DKK) Local and destination charges",
  ]),
  ...[34, 35, 36].map((c): [number, string] => [c, "Shipping details"]),
];
const HEADERS: [number, string][] = [
  [4, "20' DC"],
  [5, "40' DC / 40' HC"],
  [6, "LCL per cbm"],
  [8, "20' DC"],
  [9, "40' DC"],
  [10, "40' HC"],
  [11, "LCL per cbm"],
  [13, "Terminal fee (per cbm)"],
  [14, "TAD per container 20' equivalent unit"],
  [15, "Terminal fee (per container)"],
  [16, "B/L fee (per B/L)"],
  [17, "Customs clearance (per customs)"],
  [18, "Delivery to Køge(Per cbm) "],
  [19, "Delivery to Køge (Per container) "],
  [34, "Name of carrier"],
  [35, "Departure frequency"],
  [36, "Transit time"],
];

// Cell keys are column letters (D = 20' DC quantity, H = 20' DC USD price, S = delivery per container).
export async function buildSeaTemplate(ports: Port[]): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("IMPORT SEA");
  sheet.getCell("B2").value = "Sea transportation - Import - China";
  for (const [column, name] of GROUPS) sheet.getCell(13, column).value = name;
  for (const [column, name] of HEADERS) sheet.getCell(14, column).value = name;
  ports.forEach((port, index) => {
    const row = 15 + index;
    sheet.getCell(row, 2).value = port.city;
    for (const [column, value] of Object.entries(port.cells)) {
      sheet.getCell(`${column}${row}`).value = value;
    }
  });
  sheet.getCell(15 + ports.length, 2).value = "Total";
  return Buffer.from(await book.xlsx.writeBuffer());
}

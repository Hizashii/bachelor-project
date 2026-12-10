// These tests prove a filled-in Import Sea template is read from its header text, ignoring
// formulas, and that a file that is not the template is refused.

import { SEA_MAX_LANES } from "@freight-desk/shared";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { parseSeaTemplate, SeaTemplateError } from "./seaTemplateImport.ts";

const GROUPS: [number, string][] = [
  [4, "Quantity 12 months"],
  [5, "Quantity 12 months"],
  [6, "Quantity 12 months"],
  [8, "Price per type of unit (USD)"],
  [9, "Price per type of unit (USD)"],
  [10, "Price per type of unit (USD)"],
  [11, "Price per type of unit (USD)"],
  ...[13, 14, 15, 16, 17, 18, 19].map((c): [number, string] => [
    c,
    "Costs per unit (DKK) Local and destination charges",
  ]),
  [34, "Shipping details"],
  [35, "Shipping details"],
  [36, "Shipping details"],
];
const HEADERS = [
  "20' DC",
  "40' DC / 40' HC",
  "LCL per cbm",
  "20' DC",
  "40' DC",
  "40' HC",
  "LCL per cbm",
  "Terminal fee (per cbm)",
  "TAD per container 20' equivalent unit",
  "Terminal fee (per container)",
  "B/L fee (per B/L)",
  "Customs clearance (per customs)",
  "Delivery to Køge(Per cbm) ",
  "Delivery to Køge (Per container) ",
  "Name of carrier",
  "Departure frequency",
  "Transit time",
];
const HEADER_COLUMNS = [
  4, 5, 6, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19, 34, 35, 36,
];

async function template(fill: (sheet: ExcelJS.Worksheet) => void) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("IMPORT SEA");
  sheet.getCell("B2").value = "Sea transportation - Import - China";
  sheet.getCell("B7").value = "Vendor name:";
  sheet.getCell("D7").value = "Blue Line AS";
  for (const [column, name] of GROUPS) sheet.getCell(13, column).value = name;
  HEADER_COLUMNS.forEach((column, index) => {
    sheet.getCell(14, column).value = HEADERS[index] ?? "";
  });
  sheet.getCell("B15").value = "Shanghai";
  sheet.getCell("B16").value = "Ningbo-Zhoushan";
  sheet.getCell("B17").value = "Total";
  fill(sheet);
  return (await book.xlsx.writeBuffer()) as never;
}

describe("sea template import", () => {
  it("reads quantities, prices, charges and shipping details by header", async () => {
    const parsed = await parseSeaTemplate(
      await template((sheet) => {
        sheet.getCell("D15").value = 12;
        sheet.getCell("E15").value = 3;
        sheet.getCell("H15").value = 1250.5;
        sheet.getCell("K15").value = { formula: "H15/26", result: 48.1 };
        sheet.getCell("P15").value = "650,50";
        sheet.getCell("S15").value = 3200;
        sheet.getCell("AH15").value = "Blue Line";
        sheet.getCell("AI15").value = "Weekly";
        sheet.getCell("AJ15").value = "30 days";
      }),
    );
    expect(parsed).toMatchObject({
      countryCode: "CN",
      vendorName: "Blue Line AS",
      carrierName: "Blue Line",
      departureFrequency: "Weekly",
      transitTime: "30 days",
    });
    expect(parsed.rows.map((row) => row.city)).toEqual([
      "Shanghai",
      "Ningbo-Zhoushan",
    ]);
    expect(parsed.rows[0]).toMatchObject({
      quantities: { dc20: 12, dc40: 3, hc40: 0, lclCbm: 0 },
      usdCents: { dc20: 125_050, lcl: 4_810, dc40: null },
      charges: { blFee: 65_050, deliveryPerContainer: 320_000 },
    });
  });

  it("reads the delivery charges whatever city the header names", async () => {
    const book = await template((sheet) => {
      sheet.getCell(14, 18).value = "Delivery to Odense(Per cbm) ";
      sheet.getCell(14, 19).value = "Delivery to Odense (Per container) ";
      sheet.getCell("R15").value = 42;
      sheet.getCell("S15").value = 900;
    });
    const parsed = await parseSeaTemplate(book);
    expect(parsed.rows[0]?.charges.deliveryPerCbm).toBe(4200);
    expect(parsed.rows[0]?.charges.deliveryPerContainer).toBe(90000);
  });

  it("reads a large file with several countries, each row keeping its own country", async () => {
    const parsed = await parseSeaTemplate(
      await template((sheet) => {
        sheet.getCell("B17").value = null;
        for (let n = 15; n < 615; n += 1) {
          sheet.getCell(n, 2).value = n % 2 ? `Port ${n}` : "Shanghai";
          sheet.getCell(n, 3).value = n % 2 ? "Vietnam" : "China";
          sheet.getCell(n, 4).value = n;
        }
        sheet.getCell(615, 2).value = "Total";
      }),
    );
    expect(parsed.rows).toHaveLength(600);
    expect(parsed.rows[0]).toMatchObject({
      countryCode: "VN",
      city: "Port 15",
    });
    expect(parsed.rows[1]).toMatchObject({
      countryCode: "CN",
      city: "Shanghai",
    });
    expect(parsed.rows[599]?.quantities.dc20).toBe(614);
  });

  it("copes with typed numbers in several styles, blanks and a gap between ports", async () => {
    const parsed = await parseSeaTemplate(
      await template((sheet) => {
        sheet.getCell("B17").value = "Qingdao";
        sheet.getCell("B16").value = null;
        sheet.getCell("H15").value = "1.250,50";
        sheet.getCell("I15").value = "USD 1 250";
        sheet.getCell("J15").value = "1,250.5";
        sheet.getCell("K15").value = "N/A";
        sheet.getCell("P15").value = "-";
        sheet.getCell("H17").value = "$99";
        sheet.getCell("B18").value = "Total";
      }),
    );
    expect(parsed.rows.map((row) => row.city)).toEqual(["Shanghai", "Qingdao"]);
    expect(parsed.rows[0]?.usdCents).toMatchObject({
      dc20: 125_050,
      dc40: 125_000,
      hc40: 125_050,
      lcl: null,
    });
    expect(parsed.rows[0]?.charges.blFee).toBe(0);
    expect(parsed.rows[1]?.usdCents.dc20).toBe(9_900);
  });

  it("refuses values the platform cannot store, naming the row", async () => {
    const tooBig = await template((sheet) => {
      sheet.getCell("D15").value = 1e15;
    });
    await expect(parseSeaTemplate(tooBig)).rejects.toThrow(/Row 15.*larger/);
    const longName = await template((sheet) => {
      sheet.getCell("B15").value = "x".repeat(101);
    });
    await expect(parseSeaTemplate(longName)).rejects.toThrow(
      /Row 15.*port name/,
    );
  });

  it("refuses a file with more port rows than the platform accepts", async () => {
    await expect(
      parseSeaTemplate(
        await template((sheet) => {
          for (let n = 15; n < 15 + SEA_MAX_LANES + 1; n += 1) {
            sheet.getCell(n, 2).value = `Port ${n}`;
          }
        }),
      ),
    ).rejects.toThrow(/more than/);
  });

  it("refuses a workbook that is not the template and a bad number", async () => {
    const book = new ExcelJS.Workbook();
    book.addWorksheet("Sheet1").getCell("A1").value = "hello";
    await expect(
      parseSeaTemplate((await book.xlsx.writeBuffer()) as never),
    ).rejects.toBeInstanceOf(SeaTemplateError);
    await expect(
      parseSeaTemplate(
        await template((sheet) => {
          sheet.getCell("H15").value = "abc";
        }),
      ),
    ).rejects.toThrow(/Row 15, column H/);
  });
});

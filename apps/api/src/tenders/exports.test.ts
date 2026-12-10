// These tests prove the template download and both export formats are usable.

import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { TenderComparison } from "./bidService.ts";
import { buildComparisonPdf, buildResultWorkbook } from "./exports.ts";
import { buildFullWorkbook } from "./fullExport.ts";
import { readTemplateFile } from "./templateFiles.ts";

const comparison: TenderComparison = {
  tenderId: "11111111-1111-4111-8111-111111111111",
  currency: "DKK",
  candidates: [
    {
      carrierCompanyId: "22222222-2222-4222-8222-222222222222",
      bidVersionId: "33333333-3333-4333-8333-333333333333",
      vendorName: "Carrier A",
      result: { currency: "DKK", totalMinor: 12_500, lines: [] },
      error: null,
    },
  ],
};

describe("tender exports", () => {
  it("serves S&A's own express workbook with every country sheet", async () => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(
      (await readTemplateFile("express-price")) as never,
    );

    expect(workbook.worksheets).toHaveLength(18);
    expect(workbook.getWorksheet("DK-DE")?.getCell("B14").value).toBe("0-1 kg");
  });

  it("writes the result as a new workbook", async () => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await buildResultWorkbook(comparison));

    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      "Freight Desk result",
    ]);
    expect(workbook.worksheets[0]?.getCell("A2").value).toBe("Carrier A");
    expect(workbook.worksheets[0]?.getCell("D2").value).toBe(125);
  });

  it("creates a PDF document", async () => {
    const pdf = await buildComparisonPdf(comparison);

    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("writes every carrier row, fee and basis row into one editable workbook", async () => {
    const bid = {
      carrierCompanyId: "22222222-2222-4222-8222-222222222222",
      versionNumber: 2,
      priceTemplate: {
        vendorName: "Carrier A",
        currency: "DKK",
        countries: [
          {
            countryCode: "DE",
            bands: [
              {
                label: "0-1 kg",
                fromKg: 0,
                toKg: 1,
                economyMinor: 1050,
                expressMinor: 2100,
                pickupMinor: null,
              },
            ],
            additionalFees: [{ name: "Fuel", amountMinor: 500 }],
          },
        ],
      },
    };
    const basis = {
      tenderId: comparison.tenderId,
      revision: 1,
      updatedAtUtc: "2026-01-01T00:00:00Z",
      countries: [],
      rawShipments: [
        {
          id: "r1",
          countryCode: "DE",
          label: "0-1 kg",
          numberOfShipments: 40,
          economyShareBasisPoints: 2500,
        },
      ],
    };
    const file = await buildFullWorkbook([bid as never], basis);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(file as never);

    expect(workbook.getWorksheet("Carrier prices")?.getRow(2).values).toEqual([
      undefined,
      "Carrier A",
      2,
      "DE",
      "0-1 kg",
      10.5,
      21,
    ]);
    expect(workbook.getWorksheet("Additional fees")?.getCell("D2").value).toBe(
      5,
    );
    expect(workbook.getWorksheet("Shipment basis")?.getCell("D2").value).toBe(
      25,
    );
  });
});

import {
  calculateSeaBid,
  type SeaBid,
  type SeaLane,
  type SeaLanePrice,
} from "@freight-desk/shared";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { SeaComparison } from "./seaBids.ts";
import { buildSeaWorkbook } from "./seaWorkbook.ts";

const RATE = 70_000;
const hamburg: SeaLane = {
  id: "11111111-1111-4111-8111-111111111111",
  countryCode: "DE",
  city: "Hamburg",
  quantities: { dc20: 2, dc40: 0, hc40: 0, lclCbm: 0 },
};
const shanghai: SeaLane = {
  id: "22222222-2222-4222-8222-222222222222",
  countryCode: "CN",
  city: "Shanghai",
  quantities: { dc20: 1, dc40: 0, hc40: 3, lclCbm: 0 },
};
const noCharges = {
  terminalPerCbm: 0,
  tadPer20ft: 0,
  terminalPerContainer: 0,
  blFee: 0,
  customs: 0,
  deliveryPerCbm: 0,
  deliveryPerContainer: 0,
};
const price = (
  laneId: string,
  usdCents: Partial<SeaLanePrice["usdCents"]>,
): SeaLanePrice => ({
  laneId,
  usdCents: { dc20: null, dc40: null, hc40: null, lcl: null, ...usdCents },
  charges: noCharges,
});

function comparison(): SeaComparison {
  const lanes = [hamburg, shanghai];
  const bid: SeaBid = {
    tenderId: "99999999-9999-4999-8999-999999999999",
    carrierCompanyId: "carrier-a",
    versionNumber: 1,
    submittedAtUtc: "2026-12-02T10:00:00.000Z",
    carrierName: "Ocean A",
    departureFrequency: "Weekly",
    transitTime: "30 days",
    lanes: [
      price(hamburg.id, { dc20: 100_000 }),
      price(shanghai.id, { dc20: 120_000, hc40: 200_000 }),
    ],
  };
  return {
    tenderId: bid.tenderId,
    rateTenThousandths: RATE,
    lanes,
    candidates: [
      {
        carrierCompanyId: bid.carrierCompanyId,
        carrierName: bid.carrierName,
        versionNumber: 1,
        bid,
        result: calculateSeaBid(lanes, bid, RATE),
      },
    ],
  };
}

async function read(buffer: Buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  return workbook;
}

function columnOf(sheet: ExcelJS.Worksheet, header: string): number {
  let found = 0;
  sheet.getRow(14).eachCell((cell, column) => {
    if (cell.value === header) found = column;
  });
  if (!found) throw new Error(`No column "${header}"`);
  return found;
}

describe("sea workbook", () => {
  it("writes one sheet per country with a title, lane rows and totals", async () => {
    const workbook = await read(
      await buildSeaWorkbook({
        tenderName: "Sea 2027",
        comparison: comparison(),
      }),
    );
    expect(workbook.worksheets.map((sheet) => sheet.name).sort()).toEqual([
      "China",
      "Germany",
    ]);

    const china = workbook.getWorksheet("China");
    if (!china) throw new Error("No China sheet");
    expect(china.getCell("B2").value).toBe(
      "Sea transportation - Import - China",
    );

    const city = columnOf(china, "Port / city");
    const laneTotal = columnOf(china, "Lane total (DKK)");
    expect(china.getRow(15).getCell(city).value).toBe("Shanghai");
    // 1 x 20' DC at $1,200 plus 3 x 40' HC at $2,000, at 7.00 DKK per USD.
    expect(china.getRow(15).getCell(laneTotal).value).toBe(8_400 + 42_000);
    expect(china.getRow(16).getCell(city).value).toBe("Total Ocean A");
    expect(china.getRow(16).getCell(laneTotal).value).toBe(50_400);

    const germany = workbook.getWorksheet("Germany");
    expect(germany?.getRow(15).getCell(laneTotal).value).toBe(14_000);
  });

  it("writes the carrier details and the rate used", async () => {
    const workbook = await read(
      await buildSeaWorkbook({
        tenderName: "Sea 2027",
        comparison: comparison(),
      }),
    );
    const sheet = workbook.getWorksheet("Germany");
    if (!sheet) throw new Error("No Germany sheet");
    expect(
      sheet.getRow(15).getCell(columnOf(sheet, "Name of carrier")).value,
    ).toBe("Ocean A");
    expect(
      sheet.getRow(15).getCell(columnOf(sheet, "Exchange rate DKK/USD")).value,
    ).toBe(7);
  });
});

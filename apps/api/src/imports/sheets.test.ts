// Tests that the shipment sheet is found when an Excel file starts with other sheets.

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inspectFile } from "./inspect.ts";
import { chooseReadOptions } from "./sheets.ts";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "sheets-test-"));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

async function workbook(name: string, sheets: Record<string, unknown[][]>) {
  const path = join(dir, name);
  const book = new ExcelJS.Workbook();
  for (const [title, rows] of Object.entries(sheets)) {
    book.addWorksheet(title).addRows(rows);
  }
  await book.xlsx.writeFile(path);
  return path;
}

describe("chooseReadOptions", () => {
  it("skips instruction and summary sheets to find the shipments", async () => {
    const path = await workbook("book.xlsx", {
      Instructions: [[], ["Fill out the vendor name below."]],
      Summary: [
        ["Country", "Total"],
        ["DK", 1000],
      ],
      Shipments: [
        ["Title row"],
        ["Date", "Sender postcode", "Unloading postcode", "Weight"],
        [new Date("2025-12-10"), 8300, 2680, 2400],
      ],
    });
    const read = await chooseReadOptions(path, "xlsx");
    expect(read).toEqual({ kind: "xlsx", sheet: 2 });
    const inspection = await inspectFile(path, read);
    expect(inspection.headerRow).toBe(2);
    expect(inspection.mapping).toMatchObject({
      originPostcode: 1,
      destinationPostcode: 2,
      weightKg: 3,
    });
  });

  it("uses the first sheet when no sheet looks like shipments", async () => {
    const path = await workbook("plain.xlsx", {
      A: [["x", "y"]],
      B: [["p", "q"]],
    });
    expect(await chooseReadOptions(path, "xlsx")).toEqual({
      kind: "xlsx",
      sheet: 0,
    });
  });

  it("leaves CSV files alone", async () => {
    expect(await chooseReadOptions("any.csv", "csv")).toEqual({ kind: "csv" });
  });
});

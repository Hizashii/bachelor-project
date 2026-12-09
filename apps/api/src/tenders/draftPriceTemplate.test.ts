// These tests prove a workspace draft becomes the same price model an uploaded workbook gives.

import { verifiedTemplateView } from "@freight-desk/shared";
import { describe, expect, it } from "vitest";
import { draftToPriceTemplate } from "./draftPriceTemplate.ts";

function countryValues(sheetName: string, economy: string, express: string) {
  const sheet = verifiedTemplateView("express-price").sheets.find(
    (item) => item.name === sheetName,
  );
  const values: Record<string, string> = {};
  const rows = sheet?.sections[0]?.rows.filter((row) => row.kind === "matrix");
  for (const row of rows ?? []) {
    values[`express-price|${sheetName}|C${row.sourceRow}`] = economy;
    values[`express-price|${sheetName}|D${row.sourceRow}`] = express;
  }
  return values;
}

describe("draft to price template", () => {
  it("prices a completed country and skips countries left empty", () => {
    const template = draftToPriceTemplate(
      {
        ...countryValues("DK-DE", "42,5", "68"),
        "express-price|DK-DE|C7": "Carrier X",
        "express-price|DK-DE|E37": "150",
      },
      "fallback",
    );

    expect(template.vendorName).toBe("Carrier X");
    expect(template.countries.map((c) => c.countryCode)).toEqual(["DE"]);
    expect(template.countries[0]?.bands).toHaveLength(18);
    expect(template.countries[0]?.bands[0]).toMatchObject({
      economyMinor: 4_250,
      expressMinor: 6_800,
    });
    expect(template.countries[0]?.additionalFees).toEqual([
      { name: "Fixed am delivery (before 10.00)", amountMinor: 15_000 },
    ]);
  });

  it("carries road and environmental taxes into the bid on every country sheet", () => {
    const plain = draftToPriceTemplate(
      {
        ...countryValues("DK-DE", "42,5", "68"),
        "express-price|DK-DE|E40": "12",
        "express-price|DK-DE|E41": "7,5",
      },
      "x",
    );
    expect(plain.countries[0]?.additionalFees).toEqual([
      { name: "Road tax (per shipment)", amountMinor: 1_200 },
      { name: "Environmental tax (per shipment)", amountMinor: 750 },
    ]);
    // Norway lists two more source fees, so its tax rows sit lower.
    const extra = draftToPriceTemplate(
      {
        ...countryValues("DK-NO", "42,5", "68"),
        "express-price|DK-NO|E42": "20",
        "express-price|DK-NO|E43": "9",
      },
      "x",
    );
    expect(extra.countries[0]?.additionalFees).toEqual([
      { name: "Road tax (per shipment)", amountMinor: 2_000 },
      { name: "Environmental tax (per shipment)", amountMinor: 900 },
    ]);
  });

  it("uses the weight bands a carrier renamed and refuses a gap between them", () => {
    const values = countryValues("DK-DE", "40", "60");
    values["express-price|DK-DE|B14"] = "0-0,2 kg";
    values["express-price|DK-DE|B15"] = "0,2-5 kg";
    const bands = draftToPriceTemplate(values, "x").countries[0]?.bands;
    expect(bands?.[0]).toMatchObject({
      label: "0-0,2 kg",
      fromKg: 0,
      toKg: 0.2,
    });
    expect(bands?.[1]).toMatchObject({ fromKg: 0.2, toKg: 5 });

    values["express-price|DK-DE|B15"] = "0,5-5 kg";
    expect(() => draftToPriceTemplate(values, "x")).toThrow(
      /must start where 0-0,2 kg ends/,
    );
  });

  it("takes the vendor name from the Total cost sheet first", () => {
    const template = draftToPriceTemplate(
      {
        ...countryValues("DK-DE", "40", "60"),
        "express-price|Total cost|C7": "Main Name",
        "express-price|DK-DE|C7": "Old Name",
      },
      "fallback",
    );

    expect(template.vendorName).toBe("Main Name");
  });

  it("names the country and band when a price is missing", () => {
    const values = countryValues("DK-SE", "40", "60");
    values["express-price|DK-SE|D20"] = "";

    expect(() => draftToPriceTemplate(values, "x")).toThrow(/DK-SE.*25-30 kg/);
  });

  it("refuses an empty draft", () => {
    expect(() => draftToPriceTemplate({}, "x")).toThrow(/at least one country/);
  });

  it("refuses a price that reads two ways instead of guessing", () => {
    const values = countryValues("DK-DE", "40", "60");
    values["express-price|DK-DE|C14"] = "1,500";

    expect(() => draftToPriceTemplate(values, "x")).toThrow(/DK-DE.*two ways/);
  });

  it("does not drop a country or a fee that holds text instead of a number", () => {
    const typo = countryValues("DK-FR", "abc", "abc");
    expect(() => draftToPriceTemplate(typo, "x")).toThrow(
      /DK-FR.*not a number/,
    );

    const fee = {
      ...countryValues("DK-FR", "40", "60"),
      "express-price|DK-FR|E37": "fifty",
    };
    expect(() => draftToPriceTemplate(fee, "x")).toThrow(/DK-FR.*fifty/);
  });
});

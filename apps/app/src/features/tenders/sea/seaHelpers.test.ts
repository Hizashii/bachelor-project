import { describe, expect, it } from "vitest";
import {
  cheapestPerLane,
  countryOptions,
  formatMoney,
  parseDkk,
  parseQuantity,
  parseUsd,
  type SeaComparisonView,
} from "./seaHelpers";

describe("countryOptions", () => {
  it("lists every country by its localized name, sorted", () => {
    const en = countryOptions("en");
    expect(en).toContainEqual({ code: "DK", name: "Denmark" });
    expect(en.map((c) => c.name)).toEqual(
      [...en.map((c) => c.name)].sort((a, b) => a.localeCompare(b, "en")),
    );
    expect(countryOptions("da")).toContainEqual({
      code: "DK",
      name: "Danmark",
    });
  });
});

describe("price parsing", () => {
  it("reads USD into cents, with blank meaning not offered", () => {
    expect(parseUsd("1250.5")).toBe(125_050);
    expect(parseUsd("12,5")).toBe(1_250);
    expect(parseUsd("")).toBeNull();
    expect(parseUsd("-1")).toBe("invalid");
    expect(parseUsd("0")).toBe("invalid");
    expect(parseUsd("10000.01")).toBe("invalid");
    expect(parseUsd("1.234")).toBe("invalid");
  });

  it("reads DKK into øre, with blank meaning zero", () => {
    expect(parseDkk("")).toBe(0);
    expect(parseDkk("150,25")).toBe(15_025);
    expect(parseDkk("0.005")).toBe("invalid");
    expect(parseDkk("100001")).toBe("invalid");
  });

  it("reads whole quantities up to 10,000", () => {
    expect(parseQuantity("")).toBe(0);
    expect(parseQuantity("12")).toBe(12);
    expect(parseQuantity("10001")).toBe("invalid");
    expect(parseQuantity("1.5")).toBe("invalid");
    expect(parseQuantity("-1")).toBe("invalid");
  });

  it("formats øre and cents with two decimals", () => {
    expect(formatMoney(7_415_000, "en")).toBe("74,150.00");
    expect(formatMoney(5, "en")).toBe("0.05");
  });
});

describe("cheapestPerLane", () => {
  const view = (
    candidates: { id: string; complete: boolean; laneTotals: number[] }[],
  ): SeaComparisonView => ({
    tenderId: "t",
    rateTenThousandths: 70_000,
    lanes: [
      {
        id: "L1",
        countryCode: "DE",
        city: "Hamburg",
        quantities: { dc20: 1, dc40: 0, hc40: 0, lclCbm: 0 },
      },
      {
        id: "L2",
        countryCode: "CN",
        city: "Shanghai",
        quantities: { dc20: 1, dc40: 0, hc40: 0, lclCbm: 0 },
      },
    ],
    candidates: candidates.map((item) => ({
      carrierCompanyId: item.id,
      carrierName: item.id,
      versionNumber: 1,
      bid: {
        carrierName: item.id,
        departureFrequency: "",
        transitTime: "",
        lanes: [],
      },
      result: {
        complete: item.complete,
        totalOre: item.laneTotals.reduce((a, b) => a + b, 0),
        lanes: item.laneTotals.map((total, index) => ({
          laneId: `L${index + 1}`,
          perUnitOre: { dc20: null, dc40: null, hc40: null, lcl: null },
          totalOre: { dc20: null, dc40: null, hc40: null, lcl: null },
          laneTotalOre: total,
          missing: [],
        })),
      },
    })),
  });

  it("picks the lowest complete carrier on each lane", () => {
    const cheapest = cheapestPerLane(
      view([
        { id: "A", complete: true, laneTotals: [100, 500] },
        { id: "B", complete: true, laneTotals: [200, 300] },
      ]),
    );
    expect(cheapest.get("L1")).toBe("A");
    expect(cheapest.get("L2")).toBe("B");
  });

  it("ignores incomplete carriers and carriers with no price on the lane", () => {
    const cheapest = cheapestPerLane(
      view([
        { id: "A", complete: false, laneTotals: [1, 1] },
        { id: "B", complete: true, laneTotals: [0, 300] },
        { id: "C", complete: true, laneTotals: [200, 400] },
      ]),
    );
    expect(cheapest.get("L1")).toBe("C");
    expect(cheapest.get("L2")).toBe("B");
  });
});

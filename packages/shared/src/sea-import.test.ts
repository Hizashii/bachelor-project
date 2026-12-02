import { describe, expect, it } from "vitest";
import {
  calculateSeaBid,
  calculateSeaLane,
  exchangeRateInputSchema,
  type SeaBidInput,
  type SeaLane,
  type SeaLanePrice,
  seaLaneInputSchema,
  seaLaneKey,
} from "./sea-import.ts";

const RATE = 73_000;
const LANE_ID = "2f7d5f0e-1b0f-4c6f-8d2c-4a1b1f2d3e40";

const lane = (quantities: Partial<SeaLane["quantities"]> = {}): SeaLane => ({
  id: LANE_ID,
  countryCode: "CN",
  city: "Shanghai",
  quantities: { dc20: 0, dc40: 0, hc40: 0, lclCbm: 0, ...quantities },
});

const price = (patch: {
  usdCents?: Partial<SeaLanePrice["usdCents"]>;
  charges?: Partial<SeaLanePrice["charges"]>;
}): SeaLanePrice => ({
  laneId: LANE_ID,
  usdCents: {
    dc20: null,
    dc40: null,
    hc40: null,
    lcl: null,
    ...patch.usdCents,
  },
  charges: {
    terminalPerCbm: 0,
    tadPer20ft: 0,
    terminalPerContainer: 0,
    blFee: 0,
    customs: 0,
    deliveryPerCbm: 0,
    deliveryPerContainer: 0,
    ...patch.charges,
  },
});

describe("sea lane calculation", () => {
  it("calculates a 20' DC cost per unit", () => {
    const result = calculateSeaLane(
      lane({ dc20: 3 }),
      price({
        usdCents: { dc20: 100_000 },
        charges: {
          terminalPerContainer: 50_000,
          blFee: 20_000,
          customs: 10_000,
          deliveryPerContainer: 30_000,
          tadPer20ft: 5_000,
        },
      }),
      RATE,
    );
    expect(result.perUnitOre.dc20).toBe(845_000);
    expect(result.totalOre.dc20).toBe(2_535_000);
    expect(result.laneTotalOre).toBe(2_535_000);
  });

  it("adds TAD twice for a 40' HC and uses the HC price", () => {
    const result = calculateSeaLane(
      lane({ dc40: 1, hc40: 2 }),
      price({
        usdCents: { dc40: 200_000, hc40: 210_000 },
        charges: { tadPer20ft: 5_000, blFee: 1_000 },
      }),
      RATE,
    );
    expect(result.perUnitOre.dc40).toBe(1_460_000 + 1_000 + 10_000);
    expect(result.perUnitOre.hc40).toBe(1_533_000 + 1_000 + 10_000);
    expect(result.totalOre.hc40).toBe(2 * (1_533_000 + 1_000 + 10_000));
  });

  it("charges LCL only the per-cbm items", () => {
    const result = calculateSeaLane(
      lane({ lclCbm: 5 }),
      price({
        usdCents: { lcl: 10_000 },
        charges: {
          terminalPerCbm: 1_000,
          deliveryPerCbm: 2_000,
          blFee: 99_999,
          customs: 99_999,
          tadPer20ft: 99_999,
          terminalPerContainer: 99_999,
          deliveryPerContainer: 99_999,
        },
      }),
      RATE,
    );
    expect(result.perUnitOre.lcl).toBe(76_000);
    expect(result.totalOre.lcl).toBe(380_000);
  });

  it("treats a null price as not offered and reports it missing when quantity is above zero", () => {
    const missing = calculateSeaLane(
      lane({ dc20: 2, hc40: 1 }),
      price({ usdCents: { dc20: 100_000 } }),
      RATE,
    );
    expect(missing.perUnitOre.hc40).toBeNull();
    expect(missing.totalOre.hc40).toBeNull();
    expect(missing.missing).toEqual(["hc40"]);

    const unused = calculateSeaLane(
      lane({ dc20: 2 }),
      price({ usdCents: { dc20: 100_000 } }),
      RATE,
    );
    expect(unused.missing).toEqual([]);
  });

  it("reports every quantified type missing when the carrier sent no price for the lane", () => {
    const result = calculateSeaLane(
      lane({ dc20: 1, lclCbm: 4 }),
      undefined,
      RATE,
    );
    expect(result.missing).toEqual(["dc20", "lcl"]);
    expect(result.laneTotalOre).toBe(0);
  });

  it("rounds half up once per lane total", () => {
    const result = calculateSeaLane(
      lane({ dc20: 1 }),
      price({ usdCents: { dc20: 1 } }),
      15_000,
    );
    expect(result.totalOre.dc20).toBe(2);
    const twoUnits = calculateSeaLane(
      lane({ dc20: 3 }),
      price({ usdCents: { dc20: 1 } }),
      15_000,
    );
    expect(twoUnits.totalOre.dc20).toBe(5);
  });

  it("matches the maximum inputs exactly", () => {
    const maxPrice = price({
      usdCents: {
        dc20: 1_000_000,
        dc40: 1_000_000,
        hc40: 1_000_000,
        lcl: 1_000_000,
      },
      charges: {
        terminalPerCbm: 10_000_000,
        tadPer20ft: 10_000_000,
        terminalPerContainer: 10_000_000,
        blFee: 10_000_000,
        customs: 10_000_000,
        deliveryPerCbm: 10_000_000,
        deliveryPerContainer: 10_000_000,
      },
    });
    const rate = 999_999;
    const lanes: SeaLane[] = Array.from({ length: 200 }, (_, index) => ({
      id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      countryCode: "CN",
      city: `City ${index}`,
      quantities: { dc20: 10_000, dc40: 10_000, hc40: 10_000, lclCbm: 10_000 },
    }));
    const bid: SeaBidInput = {
      carrierName: "Max",
      departureFrequency: "Weekly",
      transitTime: "30 days",
      lanes: lanes.map((item) => ({ ...maxPrice, laneId: item.id })),
    };
    const result = calculateSeaBid(lanes, bid, rate);

    const big = (value: number) => BigInt(value);
    const half = (numerator: bigint) => (numerator * 2n + 10_000n) / 20_000n;
    const usd = big(1_000_000) * big(rate);
    const container = (tadUnits: bigint) =>
      big(10_000_000) * 3n + big(10_000_000) + big(10_000_000) * tadUnits;
    const dc20 = half(10_000n * (usd + container(1n) * 10_000n));
    const forty = half(10_000n * (usd + container(2n) * 10_000n));
    const lcl = half(10_000n * (usd + big(20_000_000) * 10_000n));
    const expectedLane = dc20 + 2n * forty + lcl;
    expect(result.complete).toBe(true);
    expect(BigInt(result.totalOre)).toBe(expectedLane * 200n);
  });
});

describe("sea bid calculation", () => {
  it("sums lanes and flags an incomplete bid", () => {
    const second: SeaLane = {
      ...lane({ dc20: 1 }),
      id: "3f7d5f0e-1b0f-4c6f-8d2c-4a1b1f2d3e41",
      city: "Ningbo",
    };
    const lanes = [lane({ dc20: 1 }), second];
    const bid: SeaBidInput = {
      carrierName: "Carrier",
      departureFrequency: "Weekly",
      transitTime: "30 days",
      lanes: [
        price({ usdCents: { dc20: 100_000 } }),
        { ...price({}), laneId: second.id },
      ],
    };
    const result = calculateSeaBid(lanes, bid, RATE);
    expect(result.totalOre).toBe(730_000);
    expect(result.complete).toBe(false);
  });
});

describe("sea schemas", () => {
  const input = {
    countryCode: "CN",
    city: "Shanghai",
    quantities: { dc20: 1, dc40: 1, hc40: 1, lclCbm: 1 },
  };

  it("rejects an unassigned or lowercase country code", () => {
    expect(
      seaLaneInputSchema.safeParse({ ...input, countryCode: "XX" }).success,
    ).toBe(false);
    expect(
      seaLaneInputSchema.safeParse({ ...input, countryCode: "cn" }).success,
    ).toBe(false);
  });

  it("rejects an empty or too long city and an oversized quantity", () => {
    expect(seaLaneInputSchema.safeParse({ ...input, city: "" }).success).toBe(
      false,
    );
    expect(
      seaLaneInputSchema.safeParse({ ...input, city: "x".repeat(101) }).success,
    ).toBe(false);
    expect(
      seaLaneInputSchema.safeParse({
        ...input,
        quantities: { ...input.quantities, dc20: 10_001 },
      }).success,
    ).toBe(false);
  });

  it("trims a city and keeps non-Latin names", () => {
    expect(seaLaneInputSchema.parse({ ...input, city: " 上海 " }).city).toBe(
      "上海",
    );
  });

  it("limits the exchange rate to 1.0000 through 99.9999", () => {
    const parse = (value: number) =>
      exchangeRateInputSchema.safeParse({
        dkkPerUsdTenThousandths: value,
        expectedRevision: 0,
      }).success;
    expect(parse(9_999)).toBe(false);
    expect(parse(1_000_000)).toBe(false);
    expect(parse(10_000)).toBe(true);
    expect(parse(999_999)).toBe(true);
  });
});

describe("sea lane key", () => {
  it("matches the same country and city ignoring case and surrounding spaces", () => {
    expect(seaLaneKey("DE", " Hamburg ")).toBe(seaLaneKey("DE", "hamburg"));
    expect(seaLaneKey("DE", "Hamburg")).not.toBe(seaLaneKey("DK", "Hamburg"));
    expect(seaLaneKey("FR", "Saint-E\u0301tienne")).toBe(
      seaLaneKey("FR", "saint-\u00e9tienne"),
    );
  });
});

import { describe, expect, it } from "vitest";
import { formatRate, parseRate } from "./exchangeRateFormat";

describe("parseRate", () => {
  it("reads a decimal with a dot or a comma", () => {
    expect(parseRate("7.3")).toBe(73_000);
    expect(parseRate("7,3")).toBe(73_000);
    expect(parseRate(" 7.3012 ")).toBe(73_012);
    expect(parseRate("10")).toBe(100_000);
  });

  it("rejects more than four decimals, out-of-range values and text", () => {
    expect(parseRate("7.31234")).toBeNull();
    expect(parseRate("0.5")).toBeNull();
    expect(parseRate("100")).toBeNull();
    expect(parseRate("abc")).toBeNull();
    expect(parseRate("")).toBeNull();
    expect(parseRate("-7")).toBeNull();
  });
});

describe("formatRate", () => {
  it("shows four decimals with the locale's separator", () => {
    expect(formatRate(73_000, "en")).toBe("7.3000");
    expect(formatRate(73_012, "da")).toBe("7,3012");
  });
});

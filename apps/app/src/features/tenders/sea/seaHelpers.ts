// Pure helpers for the sea import screens: country names, typed prices and the cheapest carrier.

import {
  COUNTRY_CODES,
  type SeaBidInput,
  type SeaLane,
  type SeaLaneResult,
} from "@freight-desk/shared";
import type { Locale } from "../../../i18n";

const MAX_USD_CENTS = 1_000_000;
const MAX_CHARGE_ORE = 10_000_000;
const MAX_QUANTITY = 10_000;

export type SeaComparisonView = {
  tenderId: string;
  rateTenThousandths: number;
  lanes: SeaLane[];
  candidates: {
    carrierCompanyId: string;
    carrierName: string;
    versionNumber: number;
    bid: SeaBidInput;
    result: { lanes: SeaLaneResult[]; totalOre: number; complete: boolean };
  }[];
};

export function countryOptions(
  locale: Locale,
): { code: string; name: string }[] {
  const names = new Intl.DisplayNames([locale], { type: "region" });
  return COUNTRY_CODES.map((code) => ({
    code,
    name: names.of(code) ?? code,
  })).sort((a, b) => a.name.localeCompare(b.name, locale));
}

// Decimal text with at most two decimals, as whole minor units; null when it is not that.
function minorUnits(input: string): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

// A blank USD price means "not offered"; zero is not a price.
export function parseUsd(input: string): number | null | "invalid" {
  if (input.trim() === "") return null;
  const cents = minorUnits(input);
  return cents === null || cents < 1 || cents > MAX_USD_CENTS
    ? "invalid"
    : cents;
}

export function parseDkk(input: string): number | "invalid" {
  if (input.trim() === "") return 0;
  const ore = minorUnits(input);
  return ore === null || ore > MAX_CHARGE_ORE ? "invalid" : ore;
}

export function parseQuantity(input: string): number | "invalid" {
  if (input.trim() === "") return 0;
  if (!/^\d+$/.test(input.trim())) return "invalid";
  const value = Number(input);
  return value > MAX_QUANTITY ? "invalid" : value;
}

export function formatMoney(minor: number, locale: Locale): string {
  return (minor / 100).toLocaleString(locale === "da" ? "da-DK" : "en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

// Lane id to the carrier with the lowest total on it. Incomplete carriers and carriers that
// did not price the lane (total 0) are left out.
export function cheapestPerLane(view: SeaComparisonView): Map<string, string> {
  const cheapest = new Map<string, { carrier: string; total: number }>();
  for (const candidate of view.candidates) {
    if (!candidate.result.complete) continue;
    for (const lane of candidate.result.lanes) {
      if (lane.laneTotalOre <= 0) continue;
      const best = cheapest.get(lane.laneId);
      if (!best || lane.laneTotalOre < best.total) {
        cheapest.set(lane.laneId, {
          carrier: candidate.carrierCompanyId,
          total: lane.laneTotalOre,
        });
      }
    }
  }
  return new Map([...cheapest].map(([laneId, item]) => [laneId, item.carrier]));
}

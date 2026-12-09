// A carrier's prices for every lane of a sea tender, with the calculated costs and the submit.

import {
  calculateSeaBid,
  type SeaBidInput,
  type SeaLane,
  type SeaLanePrice,
  samePort,
} from "@freight-desk/shared";
import { useEffect, useState } from "react";
import { ApiError } from "../../../api/client";
import { loadSeaBid, type SeaTemplateView, saveSeaBid } from "./seaApi";
import type { SeaText } from "./seaCopy";
import { parseDkk, parseUsd } from "./seaHelpers";

export const USD_FIELDS = ["dc20", "dc40", "hc40", "lcl"] as const;
export const CHARGE_FIELDS = [
  "terminalPerCbm",
  "tadPer20ft",
  "terminalPerContainer",
  "blFee",
  "customs",
  "deliveryPerCbm",
  "deliveryPerContainer",
] as const;

export type PriceEntry = {
  usd: Record<(typeof USD_FIELDS)[number], string>;
  charges: Record<(typeof CHARGE_FIELDS)[number], string>;
};
type Meta = { carrierName: string; frequency: string; transit: string };

const emptyEntry = (): PriceEntry => ({
  usd: { dc20: "", dc40: "", hc40: "", lcl: "" },
  charges: Object.fromEntries(
    CHARGE_FIELDS.map((key) => [key, ""]),
  ) as PriceEntry["charges"],
});
const text = (minor: number | null) =>
  minor === null || minor === 0 ? "" : (minor / 100).toFixed(2);

// A submitted bid as the text the sheet shows, keyed by lane.
export function entriesFromBid(bid: SeaBidInput): Record<string, PriceEntry> {
  const entries: Record<string, PriceEntry> = {};
  for (const price of bid.lanes) {
    const entry = emptyEntry();
    for (const key of USD_FIELDS) entry.usd[key] = text(price.usdCents[key]);
    for (const key of CHARGE_FIELDS)
      entry.charges[key] = text(price.charges[key]);
    entries[price.laneId] = entry;
  }
  return entries;
}

export function useSeaPrices(
  tenderId: string,
  lanes: SeaLane[],
  rate: number | null,
  enabled: boolean,
  t: SeaText,
) {
  const [entries, setEntries] = useState<Record<string, PriceEntry>>({});
  const [meta, setMeta] = useState<Meta>({
    carrierName: "",
    frequency: "",
    transit: "",
  });
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!enabled) return;
    void loadSeaBid(tenderId).then((bid) => {
      if (!bid) return;
      setEntries(entriesFromBid(bid));
      setMeta({
        carrierName: bid.carrierName,
        frequency: bid.departureFrequency,
        transit: bid.transitTime,
      });
      setMessage(`${t.submitted} ${bid.versionNumber}.`);
    });
  }, [tenderId, enabled, t.submitted]);

  const { bid, invalid } = toBid(lanes, entries, meta);
  const result =
    rate && lanes.length ? calculateSeaBid(lanes, bid, rate) : null;

  const setPrice = (
    laneId: string,
    group: "usd" | "charges",
    key: string,
    value: string,
  ) => {
    setEntries((current) => {
      const entry = current[laneId] ?? emptyEntry();
      return {
        ...current,
        [laneId]: { ...entry, [group]: { ...entry[group], [key]: value } },
      };
    });
    setMessage("");
  };

  // Fills the sheet from a carrier's filled-in template; ports not in this tender are reported.
  const importTemplate = (parsed: SeaTemplateView) => {
    const found = parsed.rows.map((item) => ({
      item,
      lane: lanes.find(
        (lane) =>
          lane.countryCode === (item.countryCode ?? parsed.countryCode) &&
          samePort(lane.city, item.city),
      ),
    }));
    setEntries((current) => {
      const next = { ...current };
      for (const { item, lane } of found) {
        if (!lane) continue;
        const entry = emptyEntry();
        for (const key of USD_FIELDS) entry.usd[key] = text(item.usdCents[key]);
        for (const key of CHARGE_FIELDS)
          entry.charges[key] = text(item.charges[key] ?? 0);
        next[lane.id] = entry;
      }
      return next;
    });
    setMeta((current) => ({
      carrierName:
        parsed.carrierName || parsed.vendorName || current.carrierName,
      frequency: parsed.departureFrequency || current.frequency,
      transit: parsed.transitTime || current.transit,
    }));
    const missing = found
      .filter(({ lane }) => !lane)
      .map(({ item }) => item.city);
    setMessage(
      `${found.length - missing.length} ${t.rowsLoaded}` +
        (missing.length ? ` ${t.notInTender}: ${missing.join(", ")}` : ""),
    );
  };

  async function submit() {
    const missingMeta =
      !bid.carrierName || !bid.departureFrequency || !bid.transitTime;
    if (invalid.size > 0 || missingMeta) return setMessage(t.invalid);
    try {
      const saved = await saveSeaBid(tenderId, bid);
      setMessage(`${t.submitted} ${saved.versionNumber}.`);
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : t.invalid);
    }
  }

  return {
    entries,
    meta,
    setMeta,
    invalid,
    result,
    message,
    setMessage,
    setPrice,
    importTemplate,
    submit,
  };
}

function toBid(
  lanes: SeaLane[],
  entries: Record<string, PriceEntry>,
  meta: Meta,
): { bid: SeaBidInput; invalid: Set<string> } {
  const invalid = new Set<string>();
  const prices = lanes.map((lane): SeaLanePrice => {
    const entry = entries[lane.id] ?? emptyEntry();
    const usdCents = {} as SeaLanePrice["usdCents"];
    for (const key of USD_FIELDS) {
      const value = parseUsd(entry.usd[key]);
      if (value === "invalid") invalid.add(`${lane.id}.usd.${key}`);
      usdCents[key] = value === "invalid" ? null : value;
    }
    const charges = {} as SeaLanePrice["charges"];
    for (const key of CHARGE_FIELDS) {
      const value = parseDkk(entry.charges[key]);
      if (value === "invalid") invalid.add(`${lane.id}.charges.${key}`);
      charges[key] = value === "invalid" ? 0 : value;
    }
    return { laneId: lane.id, usdCents, charges };
  });
  return {
    invalid,
    bid: {
      carrierName: meta.carrierName.trim(),
      departureFrequency: meta.frequency.trim(),
      transitTime: meta.transit.trim(),
      lanes: prices,
    },
  };
}

// An invited carrier prices every lane: USD per unit and DKK local and destination charges.
// Totals are calculated from the current exchange rate and are read-only.

import {
  calculateSeaBid,
  type SeaBidInput,
  type SeaLane,
  type SeaLanePrice,
} from "@freight-desk/shared";
import { useEffect, useState } from "react";
import { ApiError } from "../../../api/client";
import type { Locale } from "../../../i18n";
import { formatRate } from "../../exchange/exchangeRateFormat";
import { loadRate, loadSeaBid, loadSeaLanes, saveSeaBid } from "./seaApi";
import { seaCopy } from "./seaCopy";
import { formatMoney, parseDkk, parseUsd } from "./seaHelpers";

const USD = ["dc20", "dc40", "hc40", "lcl"] as const;
const CHARGES = [
  "terminalPerCbm",
  "tadPer20ft",
  "terminalPerContainer",
  "blFee",
  "customs",
  "deliveryPerCbm",
  "deliveryPerContainer",
] as const;

type Entry = {
  usd: Record<(typeof USD)[number], string>;
  charges: Record<(typeof CHARGES)[number], string>;
};
const emptyEntry = (): Entry => ({
  usd: { dc20: "", dc40: "", hc40: "", lcl: "" },
  charges: Object.fromEntries(
    CHARGES.map((key) => [key, ""]),
  ) as Entry["charges"],
});
const text = (minor: number | null) =>
  minor === null || minor === 0 ? "" : (minor / 100).toFixed(2);

export function SeaPriceTable({
  locale,
  tenderId,
}: {
  locale: Locale;
  tenderId: string;
}) {
  const t = seaCopy(locale);
  const [lanes, setLanes] = useState<SeaLane[]>([]);
  const [rate, setRate] = useState<number | null>(null);
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [meta, setMeta] = useState({
    carrierName: "",
    frequency: "",
    transit: "",
  });
  const [message, setMessage] = useState("");

  useEffect(() => {
    void (async () => {
      const [saved, bid, current] = await Promise.all([
        loadSeaLanes(tenderId),
        loadSeaBid(tenderId),
        loadRate(),
      ]);
      setLanes(saved?.lanes ?? []);
      setRate(current?.dkkPerUsdTenThousandths ?? null);
      const next: Record<string, Entry> = {};
      for (const lane of saved?.lanes ?? []) {
        const price = bid?.lanes.find((item) => item.laneId === lane.id);
        const entry = emptyEntry();
        if (price) {
          for (const key of USD) entry.usd[key] = text(price.usdCents[key]);
          for (const key of CHARGES)
            entry.charges[key] = text(price.charges[key]);
        }
        next[lane.id] = entry;
      }
      setEntries(next);
      if (bid) {
        setMeta({
          carrierName: bid.carrierName,
          frequency: bid.departureFrequency,
          transit: bid.transitTime,
        });
        setMessage(`${t.submitted} ${bid.versionNumber}.`);
      }
    })();
  }, [tenderId, t.submitted]);

  function parsed(): { bid: SeaBidInput | null; invalid: Set<string> } {
    const invalid = new Set<string>();
    const prices: SeaLanePrice[] = lanes.map((lane) => {
      const entry = entries[lane.id] ?? emptyEntry();
      const usdCents = {} as SeaLanePrice["usdCents"];
      for (const key of USD) {
        const value = parseUsd(entry.usd[key]);
        if (value === "invalid") invalid.add(`${lane.id}.usd.${key}`);
        usdCents[key] = value === "invalid" ? null : value;
      }
      const charges = {} as SeaLanePrice["charges"];
      for (const key of CHARGES) {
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

  const { bid, invalid } = parsed();
  const result = bid && rate ? calculateSeaBid(lanes, bid, rate) : null;

  function set(
    laneId: string,
    group: "usd" | "charges",
    key: string,
    value: string,
  ) {
    setEntries((current) => {
      const entry = current[laneId] ?? emptyEntry();
      return {
        ...current,
        [laneId]: { ...entry, [group]: { ...entry[group], [key]: value } },
      };
    });
    setMessage("");
  }

  async function submit() {
    if (
      invalid.size > 0 ||
      !bid ||
      !bid.carrierName ||
      !bid.departureFrequency ||
      !bid.transitTime
    ) {
      setMessage(t.invalid);
      return;
    }
    try {
      const saved = await saveSeaBid(tenderId, bid);
      setMessage(`${t.submitted} ${saved.versionNumber}.`);
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : t.invalid);
    }
  }

  const label: Record<string, string> = {
    dc20: t.qty20,
    dc40: t.qty40dc,
    hc40: t.qty40hc,
    lcl: t.usdLcl,
    ...Object.fromEntries(CHARGES.map((key) => [key, t[key]])),
  };

  return (
    <section
      className="white-card tender-workflow-card"
      aria-labelledby="sea-prices"
    >
      <h2 id="sea-prices">{t.priceTitle}</h2>
      {rate ? (
        <p>
          {t.rateUsed}: <strong>{formatRate(rate, locale)}</strong>
        </p>
      ) : null}
      <div className="sea-grid">
        {(
          [
            ["carrierName", t.carrierName],
            ["frequency", t.frequency],
            ["transit", t.transit],
          ] as const
        ).map(([key, name]) => (
          <label key={key} className="field">
            {name}
            <input
              value={meta[key]}
              maxLength={200}
              onChange={(event) =>
                setMeta({ ...meta, [key]: event.target.value })
              }
            />
          </label>
        ))}
      </div>
      {lanes.map((lane) => {
        const entry = entries[lane.id] ?? emptyEntry();
        const laneResult = result?.lanes.find(
          (item) => item.laneId === lane.id,
        );
        return (
          <fieldset key={lane.id} className="sea-lane">
            <legend>
              {lane.city}, {lane.countryCode}
            </legend>
            <p>
              {t.quantities}: {t.qty20} {lane.quantities.dc20} · {t.qty40dc}{" "}
              {lane.quantities.dc40} · {t.qty40hc} {lane.quantities.hc40} ·{" "}
              {t.qtyLcl} {lane.quantities.lclCbm}
            </p>
            <h3>{t.usd}</h3>
            <div className="sea-grid">
              {USD.map((key) => (
                <label key={key} className="field">
                  {label[key]} (USD)
                  <input
                    inputMode="decimal"
                    value={entry.usd[key]}
                    aria-invalid={invalid.has(`${lane.id}.usd.${key}`)}
                    onChange={(event) =>
                      set(lane.id, "usd", key, event.target.value)
                    }
                  />
                  {laneResult?.missing.includes(key) ? (
                    <span className="field-error">{t.missing}</span>
                  ) : null}
                </label>
              ))}
            </div>
            <h3>{t.charges}</h3>
            <div className="sea-grid">
              {CHARGES.map((key) => (
                <label key={key} className="field">
                  {label[key]}
                  <input
                    inputMode="decimal"
                    value={entry.charges[key]}
                    aria-invalid={invalid.has(`${lane.id}.charges.${key}`)}
                    onChange={(event) =>
                      set(lane.id, "charges", key, event.target.value)
                    }
                  />
                </label>
              ))}
            </div>
            {laneResult ? (
              <p>
                {t.perUnit}:{" "}
                {USD.map(
                  (key) =>
                    `${label[key]} ${
                      laneResult.perUnitOre[key] === null
                        ? "–"
                        : formatMoney(laneResult.perUnitOre[key] ?? 0, locale)
                    }`,
                ).join(" · ")}
                <br />
                <strong>
                  {t.laneTotal}: {formatMoney(laneResult.laneTotalOre, locale)}
                </strong>
              </p>
            ) : null}
          </fieldset>
        );
      })}
      <button
        className="button button-primary"
        type="button"
        onClick={() => void submit()}
      >
        {t.submit}
      </button>
      {message ? <p role="status">{message}</p> : null}
    </section>
  );
}

// Staff list the origins of a sea import tender: any country, a typed city and 12-month quantities.

import { seaLaneKey } from "@freight-desk/shared";
import { useEffect, useMemo, useState } from "react";
import { NavLink } from "react-router";
import { ApiError } from "../../../api/client";
import type { Locale } from "../../../i18n";
import { loadRate, loadSeaLanes, saveSeaLanes } from "./seaApi";
import { seaCopy } from "./seaCopy";
import { countryOptions, parseQuantity } from "./seaHelpers";
import { STANDARD_SEA_PORTS } from "./seaPorts";

type Row = {
  key: number;
  countryCode: string;
  city: string;
  dc20: string;
  dc40: string;
  hc40: string;
  lclCbm: string;
};

const blank = (key: number): Row => ({
  key,
  countryCode: "",
  city: "",
  dc20: "",
  dc40: "",
  hc40: "",
  lclCbm: "",
});

export function SeaLanesPanel({
  locale,
  tenderId,
  editable,
}: {
  locale: Locale;
  tenderId: string;
  editable: boolean;
}) {
  const t = seaCopy(locale);
  const countries = useMemo(() => countryOptions(locale), [locale]);
  const [rows, setRows] = useState<Row[]>([blank(0)]);
  const [revision, setRevision] = useState(0);
  const [rateSet, setRateSet] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    void loadSeaLanes(tenderId).then((saved) => {
      if (!saved) return;
      setRevision(saved.revision);
      setRows(
        saved.lanes.map((lane, index) => ({
          key: index,
          countryCode: lane.countryCode,
          city: lane.city,
          dc20: String(lane.quantities.dc20),
          dc40: String(lane.quantities.dc40),
          hc40: String(lane.quantities.hc40),
          lclCbm: String(lane.quantities.lclCbm),
        })),
      );
    });
    void loadRate().then((rate) => setRateSet(rate !== null));
  }, [tenderId]);

  const keys = rows.map((row) => seaLaneKey(row.countryCode, row.city));
  const duplicated = (index: number) =>
    rows[index]?.city.trim() !== "" &&
    keys.indexOf(keys[index] ?? "") !== index;

  function change(key: number, patch: Partial<Row>) {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
    setMessage("");
  }

  // Appends the template ports of the country chosen on the last row, skipping any already listed.
  function addStandardPorts() {
    const code = [...rows]
      .reverse()
      .find((row) => row.countryCode)?.countryCode;
    const ports = STANDARD_SEA_PORTS[code ?? ""] ?? [];
    setRows((current) => {
      const listed = new Set(
        current.map((row) => seaLaneKey(row.countryCode, row.city)),
      );
      const kept = current.filter((row) => row.city.trim());
      const added = ports
        .filter((port) => !listed.has(seaLaneKey(code ?? "", port)))
        .map((city, index) => ({
          ...blank(Math.max(0, ...kept.map((r) => r.key)) + 1 + index),
          countryCode: code ?? "",
          city,
          dc20: "0",
          dc40: "0",
          hc40: "0",
          lclCbm: "0",
        }));
      return [...kept, ...added].length ? [...kept, ...added] : [blank(0)];
    });
    setMessage("");
  }

  async function save() {
    const lanes = rows.map((row) => ({
      countryCode: row.countryCode,
      city: row.city.trim(),
      quantities: {
        dc20: parseQuantity(row.dc20),
        dc40: parseQuantity(row.dc40),
        hc40: parseQuantity(row.hc40),
        lclCbm: parseQuantity(row.lclCbm),
      },
    }));
    if (
      lanes.some(
        (lane) =>
          !lane.countryCode ||
          !lane.city ||
          Object.values(lane.quantities).includes("invalid"),
      )
    ) {
      setMessage(t.invalid);
      return;
    }
    if (new Set(keys).size !== keys.length) {
      setMessage(t.duplicate);
      return;
    }
    try {
      const saved = await saveSeaLanes(
        tenderId,
        lanes as Parameters<typeof saveSeaLanes>[1],
        revision,
      );
      setRevision(saved.revision);
      setMessage(t.saved);
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : t.invalid);
    }
  }

  return (
    <section
      className="white-card tender-workflow-card"
      aria-labelledby="sea-lanes"
    >
      <h2 id="sea-lanes">{t.lanes}</h2>
      {editable && !rateSet ? (
        <p role="alert">
          {t.rateMissing} <NavLink to="/carriers">{t.rateLink}</NavLink>
        </p>
      ) : null}
      <table className="tender-table">
        <thead>
          <tr>
            <th scope="col">{t.country}</th>
            <th scope="col">{t.city}</th>
            <th scope="col">{t.qty20}</th>
            <th scope="col">{t.qty40dc}</th>
            <th scope="col">{t.qty40hc}</th>
            <th scope="col">{t.qtyLcl}</th>
            <th scope="col" />
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.key}>
              <td>
                <select
                  aria-label={t.country}
                  disabled={!editable}
                  value={row.countryCode}
                  onChange={(event) =>
                    change(row.key, { countryCode: event.target.value })
                  }
                >
                  <option value="">{t.chooseCountry}</option>
                  {countries.map((country) => (
                    <option key={country.code} value={country.code}>
                      {country.name}
                    </option>
                  ))}
                </select>
              </td>
              <td>
                <input
                  aria-label={t.city}
                  aria-invalid={duplicated(index)}
                  disabled={!editable}
                  maxLength={100}
                  value={row.city}
                  onChange={(event) =>
                    change(row.key, { city: event.target.value })
                  }
                />
                {duplicated(index) ? (
                  <span className="field-error">{t.duplicate}</span>
                ) : null}
              </td>
              {(["dc20", "dc40", "hc40", "lclCbm"] as const).map((field) => (
                <td key={field}>
                  <input
                    aria-label={`${t.quantities}: ${field}`}
                    inputMode="numeric"
                    disabled={!editable}
                    aria-invalid={parseQuantity(row[field]) === "invalid"}
                    value={row[field]}
                    onChange={(event) =>
                      change(row.key, { [field]: event.target.value })
                    }
                  />
                </td>
              ))}
              <td>
                {editable && rows.length > 1 ? (
                  <button
                    className="text-link"
                    type="button"
                    onClick={() =>
                      setRows((current) =>
                        current.filter((r) => r.key !== row.key),
                      )
                    }
                  >
                    {t.remove}
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {editable ? (
        <div className="comparison-actions">
          <button
            className="button button-secondary"
            type="button"
            onClick={() =>
              setRows((current) => [
                ...current,
                blank(Math.max(...current.map((r) => r.key)) + 1),
              ])
            }
          >
            {t.addLane}
          </button>
          <button
            className="button button-secondary"
            type="button"
            onClick={addStandardPorts}
          >
            {t.standardPorts}
          </button>
          <button
            className="button button-primary"
            type="button"
            onClick={() => void save()}
          >
            {t.saveLanes}
          </button>
        </div>
      ) : null}
      {message ? <p role="status">{message}</p> : null}
    </section>
  );
}

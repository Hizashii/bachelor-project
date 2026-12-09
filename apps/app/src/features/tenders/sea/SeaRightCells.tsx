// The right side of a template row: the carrier's prices and charges, and what they add up to.

import type { Locale } from "../../../i18n";
import type { SeaText } from "./seaCopy";
import { formatMoney } from "./seaHelpers";
import type { LaneRow } from "./useSeaLaneRows";
import { CHARGE_FIELDS, USD_FIELDS, type useSeaPrices } from "./useSeaPrices";

type Props = {
  t: SeaText;
  locale: Locale;
  row: LaneRow;
  editable: boolean;
  visible: boolean;
  prices: Pick<
    ReturnType<typeof useSeaPrices>,
    "entries" | "result" | "invalid" | "setPrice"
  >;
};

const TYPES = ["dc20", "dc40", "hc40", "lcl"] as const;
const QUANTITY_OF = {
  dc20: "dc20",
  dc40: "dc40",
  hc40: "hc40",
  lcl: "lclCbm",
} as const;

export function SeaRightCells({
  t,
  locale,
  row,
  editable,
  visible,
  prices,
}: Props) {
  const id = row.id ?? "";
  const entry = prices.entries[id];
  const result = prices.result?.lanes.find((lane) => lane.laneId === id);
  const money = (ore: number | null | undefined) =>
    visible && ore != null ? formatMoney(ore, locale) : "";
  const input = (
    group: "usd" | "charges",
    key: string,
    value: string | undefined,
  ) => (
    <td key={`${group}${key}`} className={`sea-col-${group}`}>
      <input
        aria-label={`${row.city} ${key}`}
        inputMode="decimal"
        disabled={!editable}
        aria-invalid={prices.invalid.has(`${id}.${group}.${key}`)}
        value={visible ? (value ?? "") : ""}
        onChange={(event) =>
          prices.setPrice(id, group, key, event.target.value)
        }
      />
      {visible && group === "usd" && result?.missing.includes(key as "lcl") ? (
        <span className="field-error">{t.missing}</span>
      ) : null}
    </td>
  );
  return (
    <>
      {USD_FIELDS.map((key) => input("usd", key, entry?.usd[key]))}
      {CHARGE_FIELDS.map((key) => input("charges", key, entry?.charges[key]))}
      {TYPES.map((key) => (
        <td key={`p${key}`} className="sea-col-totals">
          {money(result?.perUnitOre[key])}
        </td>
      ))}
      {TYPES.map((key) => {
        const unit = result?.perUnitOre[key];
        const quantity = Number(row[QUANTITY_OF[key]]) || 0;
        return (
          <td key={`t${key}`} className="sea-col-totals">
            {money(unit == null ? null : unit * quantity)}
          </td>
        );
      })}
      <td className="sea-col-totals">
        <strong>{money(result?.laneTotalOre)}</strong>
      </td>
    </>
  );
}

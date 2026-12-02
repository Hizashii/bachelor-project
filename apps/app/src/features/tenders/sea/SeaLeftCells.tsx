// The left side of a template row: country, port and the 12-month quantities, set by staff.

import type { SeaText } from "./seaCopy";
import { parseQuantity } from "./seaHelpers";
import {
  type LaneRow,
  QUANTITY_FIELDS,
  type useSeaLaneRows,
} from "./useSeaLaneRows";

type Props = {
  t: SeaText;
  row: LaneRow;
  editable: boolean;
  countries: { code: string; name: string }[];
  duplicate: boolean;
  canRemove: boolean;
  state: ReturnType<typeof useSeaLaneRows>;
};

export function SeaLeftCells({
  t,
  row,
  editable,
  countries,
  duplicate,
  canRemove,
  state,
}: Props) {
  const country = countries.find((item) => item.code === row.countryCode);
  return (
    <>
      <th scope="row" className="sea-sticky sea-sticky-first">
        {editable ? (
          <select
            aria-label={t.country}
            value={row.countryCode}
            onChange={(event) =>
              state.change(row.key, { countryCode: event.target.value })
            }
          >
            <option value="">{t.chooseCountry}</option>
            {countries.map((item) => (
              <option key={item.code} value={item.code}>
                {item.name}
              </option>
            ))}
          </select>
        ) : (
          (country?.name ?? row.countryCode)
        )}
      </th>
      <th scope="row" className="sea-sticky sea-sticky-second">
        {editable ? (
          <>
            <input
              aria-label={t.city}
              aria-invalid={duplicate}
              maxLength={100}
              value={row.city}
              onChange={(event) =>
                state.change(row.key, { city: event.target.value })
              }
            />
            {duplicate ? (
              <span className="field-error">{t.duplicate}</span>
            ) : null}
            {canRemove ? (
              <button
                className="text-link"
                type="button"
                onClick={() => state.remove(row.key)}
              >
                {t.remove}
              </button>
            ) : null}
          </>
        ) : (
          row.city
        )}
      </th>
      {QUANTITY_FIELDS.map((field) => (
        <td key={field}>
          {editable ? (
            <input
              aria-label={`${t.quantities}: ${field}`}
              inputMode="numeric"
              aria-invalid={parseQuantity(row[field]) === "invalid"}
              value={row[field]}
              onChange={(event) =>
                state.change(row.key, { [field]: event.target.value })
              }
            />
          ) : (
            row[field]
          )}
        </td>
      ))}
    </>
  );
}

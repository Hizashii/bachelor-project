// Staff enter how many shipments go to each country and weight band, and the economy share.
// It mirrors columns E and J of the express workbook; the compare screen prices bids on it.

import { verifiedTemplateView } from "@freight-desk/shared";
import { useEffect, useState } from "react";
import { ApiError, apiFetch } from "../../api/client";
import type { UserRole } from "../../auth/auth";
import type { Locale } from "../../i18n";
import { getCopy } from "../../i18n";

const BASIS_POINTS_PER_PERCENT = 100;
const DEFAULT_PERCENT = "50";

const SHEETS = verifiedTemplateView("express-price").sheets.filter((sheet) =>
  sheet.name.startsWith("DK-"),
);
const COUNTRIES = SHEETS.map((sheet) => sheet.name.slice(3));
const LABELS = (SHEETS[0]?.sections[0]?.rows ?? [])
  .filter((row) => row.kind === "matrix")
  .map((row) => row.label);

type RowState = { shipments: string; percent: string };
type Grid = Record<string, Record<string, RowState>>;
type Country = {
  countryCode: string;
  rows: {
    label: string;
    numberOfShipments: number;
    economyShareBasisPoints: number;
  }[];
};
type RawShipment = {
  id: string;
  countryCode: string;
  label: string;
  numberOfShipments: number;
  economyShareBasisPoints: number;
};
type RawRowState = {
  id: string;
  countryCode: string;
  label: string;
  shipments: string;
  percent: string;
  draft?: boolean;
};
type RawEditKey = "label" | "shipments" | "percent";
type Saved = {
  revision: number;
  countries: Country[];
  rawShipments?: RawShipment[];
} | null;

function toGrid(countries: Country[]): Grid {
  const grid: Grid = {};
  for (const country of countries) {
    grid[country.countryCode] = {};
    for (const row of country.rows) {
      grid[country.countryCode][row.label] = {
        shipments: String(row.numberOfShipments),
        percent: String(row.economyShareBasisPoints / BASIS_POINTS_PER_PERCENT),
      };
    }
  }
  return grid;
}

function toCountries(grid: Grid): Country[] {
  return Object.entries(grid).map(([countryCode, rows]) => ({
    countryCode,
    rows: Object.entries(rows)
      .filter(([, row]) => row.shipments.trim() !== "")
      .map(([label, row]) => ({
        label,
        numberOfShipments: Number(row.shipments),
        economyShareBasisPoints: Math.round(
          parseDecimal(row.percent || DEFAULT_PERCENT) *
            BASIS_POINTS_PER_PERCENT,
        ),
      })),
  }));
}

function rawRowsOf(
  countries: Country[],
  rawShipments?: RawShipment[],
): RawRowState[] {
  if (rawShipments?.length) {
    return rawShipments.map((row) => ({
      id: row.id,
      countryCode: row.countryCode,
      label: row.label,
      shipments: String(row.numberOfShipments),
      percent: String(row.economyShareBasisPoints / BASIS_POINTS_PER_PERCENT),
      draft: false,
    }));
  }
  return countries.flatMap((item) =>
    item.rows.map((row) => ({
      id: `${item.countryCode}:${row.label}`,
      countryCode: item.countryCode,
      label: row.label,
      shipments: String(row.numberOfShipments),
      percent: String(row.economyShareBasisPoints / BASIS_POINTS_PER_PERCENT),
      draft: false,
    })),
  );
}

// Staff other than a master cannot choose the Economy percentage, so a new row copies the one
// already used for its country. Without one, a master has to set it first.
function inheritedPercent(
  rows: RawRowState[],
  country: string,
  role: UserRole,
): string {
  if (role === "master") return "";
  const sameCountry = rows.find(
    (row) => row.countryCode === country && row.percent !== "",
  );
  return sameCountry?.percent ?? "";
}

function rawShipmentsOf(rows: RawRowState[]): RawShipment[] {
  return rows
    .filter(
      (row) =>
        row.label.trim() !== "" &&
        row.shipments.trim() !== "" &&
        row.percent.trim() !== "",
    )
    .map((row) => ({
      id: row.id,
      countryCode: row.countryCode,
      label: row.label,
      numberOfShipments: Number(row.shipments),
      economyShareBasisPoints: Math.round(
        parseDecimal(row.percent) * BASIS_POINTS_PER_PERCENT,
      ),
    }));
}

function parseDecimal(value: string): number {
  return Number(value.trim().replace(",", "."));
}

function hasInvalidRawValue(row: RawRowState): boolean {
  if (row.label.trim() === "" || row.shipments.trim() === "") return false;
  const shipments = Number(row.shipments);
  const percent = parseDecimal(row.percent);
  return (
    !Number.isInteger(shipments) ||
    shipments < 0 ||
    !Number.isFinite(percent) ||
    percent < 0 ||
    percent > 100
  );
}

export function ShipmentBasisPanel({
  locale,
  tenderId,
  role,
}: {
  locale: Locale;
  tenderId: string;
  role: UserRole;
}) {
  const copy = getCopy(locale);
  const [grid, setGrid] = useState<Grid>({});
  const [revision, setRevision] = useState(0);
  const [country, setCountry] = useState(COUNTRIES[0] ?? "DE");
  const [rawRows, setRawRows] = useState<RawRowState[]>([]);
  const [message, setMessage] = useState("");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    void apiFetch<{ basis: Saved }>(`/api/tenders/${tenderId}/basis`)
      .then(({ basis }) => {
        setGrid(toGrid(basis?.countries ?? []));
        setRawRows(rawRowsOf(basis?.countries ?? [], basis?.rawShipments));
        setRevision(basis?.revision ?? 0);
        setLoaded(true);
      })
      .catch(() => setMessage(copy.requestFailed));
  }, [tenderId, copy.requestFailed]);

  function edit(label: string, key: keyof RowState, value: string) {
    const rows = grid[country] ?? {};
    const current = rows[label] ?? { shipments: "", percent: DEFAULT_PERCENT };
    setGrid({
      ...grid,
      [country]: { ...rows, [label]: { ...current, [key]: value } },
    });
    setRawRows((currentRows) =>
      currentRows.map((row) =>
        row.countryCode === country && row.label === label
          ? {
              ...row,
              ...(key === "shipments"
                ? { shipments: value }
                : { percent: value }),
            }
          : row,
      ),
    );
    setMessage("");
  }

  function editRaw(id: string, key: RawEditKey, value: string) {
    setRawRows((currentRows) =>
      currentRows.map((row) =>
        row.id === id ? { ...row, [key]: value } : row,
      ),
    );
    setGrid((currentGrid) => {
      if (key === "label") return currentGrid;
      const currentRows = currentGrid[country] ?? {};
      const raw = rawRows.find((row) => row.id === id);
      if (!raw) return currentGrid;
      const gridRow = currentRows[raw.label];
      if (!gridRow) return currentGrid;
      return {
        ...currentGrid,
        [country]: {
          ...currentRows,
          [raw.label]: {
            ...gridRow,
            ...(key === "shipments"
              ? { shipments: value }
              : { percent: value }),
          },
        },
      };
    });
    setMessage("");
  }

  function addRawRow() {
    setRawRows((currentRows) => [
      ...currentRows,
      {
        id: `manual-${Date.now()}-${currentRows.length}`,
        countryCode: country,
        label: LABELS[0] ?? "",
        shipments: "",
        percent: inheritedPercent(currentRows, country, role),
        draft: true,
      },
    ]);
    setMessage("");
  }

  async function save() {
    if (rawRows.some(hasInvalidRawValue)) {
      setMessage(copy.basisInvalidRawData);
      return;
    }
    try {
      const saved = await apiFetch<{ revision: number }>(
        `/api/tenders/${tenderId}/basis`,
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            countries: toCountries(grid),
            rawShipments: rawShipmentsOf(rawRows),
            revision,
          }),
        },
      );
      setRevision(saved.revision);
      setMessage(copy.basisSaved);
    } catch (error) {
      setMessage(
        error instanceof ApiError ? error.message : copy.requestFailed,
      );
    }
  }

  async function importFile(file: File) {
    try {
      const { countries } = await apiFetch<{ countries: Country[] }>(
        `/api/tenders/${tenderId}/basis/import`,
        {
          method: "POST",
          headers: { "content-type": "application/octet-stream" },
          body: file,
        },
      );
      setGrid(toGrid(countries));
      setRawRows(rawRowsOf(countries));
      setMessage(copy.basisImported);
    } catch (error) {
      setMessage(
        error instanceof ApiError ? error.message : copy.requestFailed,
      );
    }
  }

  const filled = toCountries(grid).filter((item) => item.rows.length > 0);
  return (
    <section
      className="white-card tender-workflow-card"
      aria-labelledby="basis-title"
    >
      <h2 id="basis-title">{copy.basisTitle}</h2>
      {role === "master" ? null : (
        <p className="inline-note">{copy.economyShareLocked}</p>
      )}
      <p>
        {filled.length} {copy.basisCountries}
      </p>
      <div className="comparison-actions">
        <label>
          {copy.country}
          <select
            value={country}
            onChange={(event) => setCountry(event.target.value)}
          >
            {COUNTRIES.map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </label>
        <label className="button button-secondary">
          {copy.importBasis}
          <input
            type="file"
            accept=".xlsx"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importFile(file);
            }}
          />
        </label>
      </div>
      <BasisTable
        disabled={!loaded}
        economyEditable={role === "master"}
        copy={copy}
        country={country}
        rows={grid[country] ?? {}}
        onEdit={edit}
      />
      <RawShipmentTable
        disabled={!loaded}
        economyEditable={role === "master"}
        copy={copy}
        rows={rawRows.filter((row) => row.countryCode === country)}
        onEdit={editRaw}
        onAdd={addRawRow}
      />
      <button
        className="button button-primary"
        type="button"
        disabled={!loaded}
        onClick={() => void save()}
      >
        {copy.saveBasis}
      </button>
      {message ? <p role="status">{message}</p> : null}
    </section>
  );
}

function RawShipmentTable({
  disabled,
  economyEditable,
  copy,
  rows,
  onEdit,
  onAdd,
}: {
  disabled: boolean;
  economyEditable: boolean;
  copy: ReturnType<typeof getCopy>;
  rows: RawRowState[];
  onEdit: (id: string, key: RawEditKey, value: string) => void;
  onAdd: () => void;
}) {
  return (
    <div className="basis-raw-data">
      <div className="comparison-actions">
        <div>
          <h3>{copy.basisRawData}</h3>
          <p className="inline-note">{copy.basisRawDataDetail}</p>
        </div>
        <button
          className="button button-secondary"
          type="button"
          disabled={disabled}
          onClick={onAdd}
        >
          {copy.addShipment}
        </button>
      </div>
      <div className="table-scroll">
        <table className="comparison-table">
          <thead>
            <tr>
              <th>{copy.weightBand}</th>
              <th>{copy.basisShipments}</th>
              <th>{copy.economyShare}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  {row.draft ? (
                    <select
                      aria-label={`${copy.addShipment} ${copy.weightBand}`}
                      disabled={disabled}
                      value={row.label}
                      onChange={(event) =>
                        onEdit(row.id, "label", event.target.value)
                      }
                    >
                      {LABELS.map((label) => (
                        <option key={label} value={label}>
                          {label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    row.label
                  )}
                </td>
                <td>
                  <input
                    aria-label={`${row.label} ${copy.basisRawShipments}`}
                    disabled={disabled}
                    inputMode="numeric"
                    value={row.shipments}
                    onChange={(event) =>
                      onEdit(row.id, "shipments", event.target.value)
                    }
                  />
                </td>
                <td>
                  <input
                    aria-label={`${row.label} ${copy.basisRawEconomyShare}`}
                    disabled={disabled || !economyEditable}
                    inputMode="decimal"
                    value={row.percent}
                    onChange={(event) =>
                      onEdit(row.id, "percent", event.target.value)
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function BasisTable({
  disabled,
  economyEditable,
  copy,
  country,
  rows,
  onEdit,
}: {
  disabled: boolean;
  economyEditable: boolean;
  copy: ReturnType<typeof getCopy>;
  country: string;
  rows: Record<string, RowState>;
  onEdit: (label: string, key: keyof RowState, value: string) => void;
}) {
  return (
    <table className="comparison-table">
      <thead>
        <tr>
          <th>{copy.weightBand}</th>
          <th>{copy.basisShipments}</th>
          <th>{copy.economyShare}</th>
        </tr>
      </thead>
      <tbody>
        {LABELS.map((label) => (
          <tr key={label}>
            <td>{label}</td>
            <td>
              <input
                aria-label={`${country} ${label} ${copy.basisShipments}`}
                disabled={disabled}
                inputMode="numeric"
                value={rows[label]?.shipments ?? ""}
                onChange={(event) =>
                  onEdit(label, "shipments", event.target.value)
                }
              />
            </td>
            <td>
              <input
                aria-label={`${country} ${label} ${copy.economyShare}`}
                disabled={disabled || !economyEditable}
                inputMode="decimal"
                value={rows[label]?.percent ?? DEFAULT_PERCENT}
                onChange={(event) =>
                  onEdit(label, "percent", event.target.value)
                }
              />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

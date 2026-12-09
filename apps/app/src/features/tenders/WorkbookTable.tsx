import {
  bandBoundsOf,
  parseDecimalInput,
  type WorkbookCellKind,
  type WorkbookColumn,
  type WorkbookSection,
  type WorkbookSheet,
} from "@freight-desk/shared";
import { ScrollFrame } from "../../components/ScrollFrame";

export type BasisCountry = {
  countryCode: string;
  rows: {
    label: string;
    numberOfShipments: number;
    economyShareBasisPoints: number;
  }[];
};

export type WorkbookTableProps = {
  templateId: string;
  sheet: WorkbookSheet;
  values: Record<string, string | null>;
  errors: Record<string, string>;
  // The shipment volumes of the tender, used to show what the prices add up to.
  basis?: BasisCountry[];
  onChange: (cellId: string, value: string) => void;
  onBlur: (cellId: string, kind: WorkbookCellKind) => void;
};

export function WorkbookTable({
  templateId,
  sheet,
  values,
  errors,
  basis,
  onChange,
  onBlur,
}: WorkbookTableProps) {
  return (
    <ScrollFrame className="workbook-table-scroll">
      {sheet.notes ? (
        <div className="workbook-source-notes">
          {sheet.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      ) : null}
      <div className="workbook-table-stack">
        {sheet.sections.map((section, index) => (
          <div key={section.key}>
            <WorkbookSectionTable
              startOpen={index === 0}
              templateId={templateId}
              sheet={sheet}
              section={section}
              values={values}
              errors={errors}
              basis={basis}
              onChange={onChange}
              onBlur={onBlur}
            />
          </div>
        ))}
      </div>
    </ScrollFrame>
  );
}

// True when a cell in one of the section's rows has a validation message. The cell id ends
// with the workbook row number, so the rows are matched on that.
function sectionHasError(
  templateId: string,
  sheet: WorkbookSheet,
  section: WorkbookSection,
  errors: Record<string, string>,
): boolean {
  const prefix = `${templateId}|${sheet.name}|`;
  const rows = new Set(section.rows.map((row) => String(row.sourceRow)));
  return Object.keys(errors).some(
    (id) => id.startsWith(prefix) && rows.has(id.match(/(\d+)$/)?.[1] ?? ""),
  );
}

function WorkbookSectionTable({
  startOpen,
  templateId,
  sheet,
  section,
  values,
  errors,
  basis,
  onChange,
  onBlur,
}: WorkbookTableProps & { section: WorkbookSection; startOpen: boolean }) {
  const groups = groupedColumns(section.columns);
  const figures =
    section.key === "parcel-cost"
      ? bandFigures(templateId, sheet, section, values, basis)
      : null;
  return (
    <details
      className="workbook-section"
      open={startOpen || sectionHasError(templateId, sheet, section, errors)}
    >
      <summary className="workbook-section-heading">
        <h3>{section.title}</h3>
        {section.sourceHeaderRow ? (
          <span>Source row {section.sourceHeaderRow}</span>
        ) : null}
      </summary>
      <table className="workbook-table">
        <thead>
          {groups.some((group) => group.label) ? (
            <tr className="workbook-group-row">
              <th
                className="workbook-identifying-column"
                rowSpan={2}
                scope="col"
              >
                {section.rowHeaderLabel ?? "Structure"}
              </th>
              {groups.map((group) => (
                <th
                  key={group.key}
                  colSpan={group.columns.length}
                  scope="colgroup"
                >
                  {group.label}
                </th>
              ))}
            </tr>
          ) : null}
          <tr>
            {!groups.some((group) => group.label) ? (
              <th className="workbook-identifying-column" scope="col">
                {section.rowHeaderLabel ?? "Structure"}
              </th>
            ) : null}
            {section.columns.map((column) => (
              <th key={column.key} scope="col">
                <span>{column.label}</span>
                <small>{columnMeta(column)}</small>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {section.rows.map((row) => (
            <tr
              className={row.kind === "total" ? "workbook-total-row" : ""}
              key={row.key}
            >
              <th className="workbook-identifying-column" scope="row">
                {figures && row.kind !== "total" ? (
                  <input
                    aria-label={`${sheet.name} — ${section.rowHeaderLabel ?? "Weight"} ${row.sourceRow}`}
                    aria-invalid={
                      errors[bandCellId(templateId, sheet, row.sourceRow)]
                        ? true
                        : undefined
                    }
                    className="workbook-input"
                    type="text"
                    value={
                      values[bandCellId(templateId, sheet, row.sourceRow)] ??
                      row.label
                    }
                    onChange={(event: { currentTarget: HTMLInputElement }) =>
                      onChange(
                        bandCellId(templateId, sheet, row.sourceRow),
                        event.currentTarget.value,
                      )
                    }
                  />
                ) : (
                  <span>{row.label}</span>
                )}
                {errors[bandCellId(templateId, sheet, row.sourceRow)] ? (
                  <span className="workbook-cell-error" role="alert">
                    {errors[bandCellId(templateId, sheet, row.sourceRow)]}
                  </span>
                ) : null}
                <small>Row {row.sourceRow}</small>
              </th>
              {section.columns.map((column) => {
                const cellId = makeCellId(
                  templateId,
                  sheet.name,
                  column,
                  row.sourceRow,
                );
                const kind = effectiveKind(row.kind, column.kind);
                return (
                  <td
                    className={
                      kind === "structural" || kind === "formula"
                        ? "workbook-readonly-cell"
                        : ""
                    }
                    key={column.key}
                  >
                    {kind === "structural" || kind === "formula" ? (
                      <span
                        className={`workbook-readonly-value ${kind === "formula" ? "workbook-formula-cell" : "workbook-structural-cell"}`}
                        role="img"
                        aria-label={
                          kind === "formula"
                            ? `${sheet.name} ${row.label} ${column.label}: ${figures?.[row.key]?.[column.key] ?? "formula result not calculated"}`
                            : `${sheet.name} ${row.label} ${column.label}: structural value`
                        }
                      >
                        {figures?.[row.key]?.[column.key] ??
                          (kind === "structural"
                            ? (row.structuralValues?.[column.key] ?? "")
                            : "")}
                      </span>
                    ) : (
                      <>
                        <input
                          aria-label={cellLabel(sheet, row.label, column)}
                          aria-invalid={errors[cellId] ? true : undefined}
                          className={`workbook-input ${isNumeric(kind) ? "numeric-input" : ""}`}
                          inputMode={isNumeric(kind) ? "decimal" : "text"}
                          type="text"
                          value={values[cellId] ?? ""}
                          onBlur={() => onBlur(cellId, kind)}
                          onChange={(event: {
                            currentTarget: HTMLInputElement;
                          }) => onChange(cellId, event.currentTarget.value)}
                        />
                        {errors[cellId] ? (
                          <span className="workbook-cell-error" role="alert">
                            {errors[cellId]}
                          </span>
                        ) : null}
                      </>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

function bandCellId(
  templateId: string,
  sheet: WorkbookSheet,
  sourceRow: number,
): string {
  return `${templateId}|${sheet.name}|B${sourceRow}`;
}

type Figures = Record<string, Record<string, string>>;

function decimalOf(raw: string | null | undefined): number | null {
  if (!raw || raw.trim() === "") return null;
  const da = parseDecimalInput(raw, "da");
  const parsed = da.ok ? da : parseDecimalInput(raw, "en");
  return parsed.ok ? parsed.value : null;
}

const MONEY = new Intl.NumberFormat("da-DK", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

// The shipments and total of each weight band, worked out from the typed prices and the
// tender's volumes. Each volume band is priced by the row whose weight range holds its upper
// limit, so a carrier's own band names still give a total. Nothing here is saved.
function bandFigures(
  templateId: string,
  sheet: WorkbookSheet,
  section: WorkbookSection,
  values: Record<string, string | null>,
  basis: BasisCountry[] | undefined,
): Figures | null {
  const country = basis?.find(
    (candidate) => `DK-${candidate.countryCode}` === sheet.name,
  );
  if (!country) return null;
  const rows = section.rows.filter((row) => row.kind !== "total");
  const bands = rows.map((row) => {
    const label = values[bandCellId(templateId, sheet, row.sourceRow)]?.trim();
    return {
      row,
      bounds: bandBoundsOf(label || row.label),
      economy: decimalOf(
        values[`${templateId}|${sheet.name}|C${row.sourceRow}`],
      ),
      express: decimalOf(
        values[`${templateId}|${sheet.name}|D${row.sourceRow}`],
      ),
      shipments: 0,
      total: 0,
    };
  });
  for (const volume of country.rows) {
    const limits = bandBoundsOf(volume.label);
    if (!limits) continue;
    const weight = limits.toKg ?? limits.fromKg + 1;
    const band = bands.find(
      (candidate) =>
        candidate.bounds &&
        weight > candidate.bounds.fromKg &&
        (candidate.bounds.toKg === null || weight <= candidate.bounds.toKg),
    );
    if (!band) continue;
    band.shipments += volume.numberOfShipments;
    const share = volume.economyShareBasisPoints / 10_000;
    band.total +=
      band.economy === null || band.express === null
        ? Number.NaN
        : volume.numberOfShipments *
          (band.economy * share + band.express * (1 - share));
  }
  const figures: Figures = {};
  let shipments = 0;
  let total = 0;
  for (const band of bands) {
    figures[band.row.key] = {
      shipments: String(band.shipments),
      total:
        band.shipments === 0 || Number.isNaN(band.total)
          ? ""
          : MONEY.format(band.total),
    };
    shipments += band.shipments;
    total += band.shipments === 0 || Number.isNaN(band.total) ? 0 : band.total;
  }
  const totalRow = section.rows.find((row) => row.kind === "total");
  if (totalRow) {
    figures[totalRow.key] = {
      shipments: String(shipments),
      total: MONEY.format(total),
    };
  }
  return figures;
}

function groupedColumns(columns: WorkbookColumn[]) {
  const groups: { key: string; label: string; columns: WorkbookColumn[] }[] =
    [];
  for (const column of columns) {
    const label = column.group ?? "";
    const previous = groups.at(-1);
    if (previous?.label === label) previous.columns.push(column);
    else
      groups.push({ key: `${label}-${column.key}`, label, columns: [column] });
  }
  return groups;
}

function effectiveKind(
  rowKind: "matrix" | "total" | "structural" | undefined,
  columnKind: WorkbookCellKind,
): WorkbookCellKind {
  if (rowKind === "total" && columnKind.startsWith("editable"))
    return "formula";
  return columnKind;
}

function isNumeric(kind: WorkbookCellKind): boolean {
  return kind === "editable-decimal" || kind === "editable-currency";
}

function makeCellId(
  templateId: string,
  sheetName: string,
  column: WorkbookColumn,
  sourceRow: number,
): string {
  return `${templateId}|${sheetName}|${column.sourceColumn ?? column.key}${sourceRow}`;
}

function cellLabel(
  sheet: WorkbookSheet,
  rowLabel: string,
  column: WorkbookColumn,
): string {
  const details = [sheet.name, rowLabel, column.label];
  if (column.unit) details.push(column.unit);
  if (column.currency) details.push(column.currency);
  return details.join(" — ");
}

function columnMeta(column: WorkbookColumn): string {
  if (column.currency) return column.currency;
  if (column.unit) return column.unit;
  if (column.kind === "formula") return "formula";
  if (column.kind === "structural") return "fixed";
  return "input";
}

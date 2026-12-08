// Workbook cell rules used when a carrier edits a tender price template.
// It does not update draft state or display validation messages.

import type { WorkbookCellKind, WorkbookSheet } from "@freight-desk/shared";

export function kindForCell(
  sheets: WorkbookSheet[],
  key: string,
): WorkbookCellKind | null {
  const parts = key.split("|");
  if (parts.length !== 3) return null;
  const sheet = sheets.find((candidate) => candidate.name === parts[1]);
  if (!sheet) return null;
  if (parts[2] === "C7" || parts[2] === "D7") return "editable-text";
  const match = /^([A-Z]+)(\d+)$/.exec(parts[2]);
  if (!match) return null;
  const sourceColumn = match[1];
  const sourceRow = Number(match[2]);
  for (const section of sheet.sections) {
    const row = section.rows.find(
      (candidate) => candidate.sourceRow === sourceRow,
    );
    const column = section.columns.find(
      (candidate) => candidate.sourceColumn === sourceColumn,
    );
    if (row && column) {
      return row.kind === "total" && column.kind.startsWith("editable")
        ? "formula"
        : column.kind;
    }
  }
  return null;
}

export function isDecimalKind(kind: WorkbookCellKind): boolean {
  return kind === "editable-decimal" || kind === "editable-currency";
}

export function removeCellError(
  errors: Record<string, string>,
  key: string,
): Record<string, string> {
  const next = { ...errors };
  delete next[key];
  return next;
}

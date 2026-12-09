import type { WorkbookSheet } from "@freight-desk/shared";
import { describe, expect, it } from "vitest";
import {
  isDecimalKind,
  kindForCell,
  removeCellError,
} from "./tenderTemplateValidation";

const sheets: WorkbookSheet[] = [
  {
    name: "Prices",
    role: "carrier",
    sections: [
      {
        key: "main",
        title: "Main",
        columns: [
          {
            key: "zone",
            label: "Zone",
            kind: "structural",
            unit: null,
            currency: null,
            sourceColumn: "A",
          },
          {
            key: "rate",
            label: "Rate",
            kind: "editable-currency",
            unit: null,
            currency: "DKK",
            sourceColumn: "B",
          },
        ],
        rows: [
          { key: "r1", label: "Row 1", sourceRow: 5 },
          { key: "sum", label: "Total", sourceRow: 9, kind: "total" },
        ],
      },
    ],
  },
];

describe("kindForCell", () => {
  it("finds the column kind for a cell in a data row", () => {
    expect(kindForCell(sheets, "express-price|Prices|B5")).toBe(
      "editable-currency",
    );
    expect(kindForCell(sheets, "express-price|Prices|A5")).toBe("structural");
  });

  it("treats an editable column in a total row as a formula", () => {
    expect(kindForCell(sheets, "express-price|Prices|B9")).toBe("formula");
  });

  it("keeps the two free-text header cells editable", () => {
    expect(kindForCell(sheets, "express-price|Prices|C7")).toBe(
      "editable-text",
    );
    expect(kindForCell(sheets, "express-price|Prices|D7")).toBe(
      "editable-text",
    );
  });

  it("returns null for malformed keys and unknown sheets, rows or columns", () => {
    expect(kindForCell(sheets, "B5")).toBeNull();
    expect(kindForCell(sheets, "express-price|Other|B5")).toBeNull();
    expect(kindForCell(sheets, "express-price|Prices|B99")).toBeNull();
    expect(kindForCell(sheets, "express-price|Prices|Z5")).toBeNull();
    expect(kindForCell(sheets, "express-price|Prices|not-a-cell")).toBeNull();
  });
});

describe("isDecimalKind", () => {
  it("is true only for editable number cells", () => {
    expect(isDecimalKind("editable-decimal")).toBe(true);
    expect(isDecimalKind("editable-currency")).toBe(true);
    expect(isDecimalKind("editable-text")).toBe(false);
    expect(isDecimalKind("formula")).toBe(false);
    expect(isDecimalKind("structural")).toBe(false);
  });
});

describe("removeCellError", () => {
  it("drops one error without changing the original object", () => {
    const errors = { a: "bad", b: "worse" };
    expect(removeCellError(errors, "a")).toEqual({ b: "worse" });
    expect(errors).toEqual({ a: "bad", b: "worse" });
  });
});

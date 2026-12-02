// Picks which worksheet of an Excel file holds the shipments: the one whose header row
// matches the most shipment fields. Files often start with an instructions or summary sheet.
// Not for reading the rows themselves: see readRows.ts.

import { suggestMapping } from "@freight-desk/shared";
import ExcelJS from "exceljs";
import { splitHeader } from "./inspect.ts";
import { importLimits } from "./limits.ts";
import { type FileKind, type ReadOptions, rowValues } from "./readRows.ts";
import { assertSafeXlsx } from "./zipCheck.ts";

type Rows = ReturnType<typeof rowValues>[];

async function topRows(sheet: AsyncIterable<ExcelJS.Row>): Promise<Rows> {
  const rows: Rows = [];
  for await (const row of sheet) {
    rows.push(rowValues(row.values));
    if (rows.length >= importLimits.headerSearchRows) break;
  }
  return rows;
}

// How many shipment fields the sheet's header row would fill.
async function scoreSheet(rows: Rows): Promise<number> {
  async function* generate() {
    yield* rows;
  }
  const { headers } = await splitHeader(generate());
  return Object.keys(suggestMapping(headers).mapping).length;
}

async function* streamTopRows(path: string): AsyncGenerator<Rows> {
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(path, {
    sharedStrings: "cache",
    hyperlinks: "ignore",
    styles: "ignore",
    worksheets: "emit",
  });
  for await (const sheet of reader) yield await topRows(sheet);
}

// Same fallback as readRows.ts: some files cannot be streamed, so small ones are loaded whole.
async function* loadTopRows(path: string): AsyncGenerator<Rows> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(path);
  for (const sheet of book.worksheets) {
    const rows: Rows = [];
    sheet.eachRow({ includeEmpty: true }, (row) => {
      if (rows.length < importLimits.headerSearchRows) {
        rows.push(rowValues(row.values));
      }
    });
    yield rows;
  }
}

async function* sheetsTopRows(path: string): AsyncGenerator<Rows> {
  let yielded = false;
  try {
    for await (const rows of streamTopRows(path)) {
      yielded = true;
      yield rows;
    }
  } catch (error) {
    const expanded = await assertSafeXlsx(path);
    if (yielded || expanded > importLimits.maxFallbackBytes) throw error;
    yield* loadTopRows(path);
  }
}

async function bestSheetIndex(path: string): Promise<number> {
  let best = { index: 0, score: -1 };
  let index = 0;
  for await (const rows of sheetsTopRows(path)) {
    const score = await scoreSheet(rows);
    if (score > best.score) best = { index, score };
    index += 1;
  }
  return best.index;
}

export async function chooseReadOptions(
  path: string,
  kind: FileKind,
): Promise<ReadOptions> {
  if (kind !== "xlsx") return { kind };
  // A file the streaming reader cannot scan is still read from its first sheet as before.
  const sheet = await bestSheetIndex(path).catch(() => 0);
  return { kind, sheet };
}

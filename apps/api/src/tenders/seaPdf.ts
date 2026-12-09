// Writes the sea import comparison as a PDF: the total per carrier, then one row per origin
// with a column per carrier, cheapest marked. Values are the ones the system calculated.

import PDFDocument from "pdfkit";
import type { SeaComparison } from "./seaBids.ts";

const MARGIN = 40;
const ROW_HEIGHT = 14;
const LABEL_WIDTH = 190;
const MAX_CARRIER_COLUMNS = 6;

const dkk = (ore: number) =>
  (ore / 100).toLocaleString("da-DK", { minimumFractionDigits: 2 });

export function buildSeaPdf(
  tenderName: string,
  comparison: SeaComparison,
): Promise<Buffer> {
  const document = new PDFDocument({ size: "A4", margin: MARGIN });
  const chunks: Buffer[] = [];
  return new Promise((resolve, reject) => {
    document.on("data", (chunk: Buffer) => chunks.push(chunk));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
    writeSummary(document, tenderName, comparison);
    writeLaneTable(document, comparison);
    document.end();
  });
}

function writeSummary(
  document: PDFKit.PDFDocument,
  tenderName: string,
  comparison: SeaComparison,
): void {
  document.fontSize(16).text(tenderName);
  document
    .fontSize(9)
    .text(
      `Sea import comparison, DKK per USD ${comparison.rateTenThousandths / 10_000}`,
    );
  document.moveDown();
  comparison.candidates.forEach((candidate, index) => {
    const status = candidate.result.complete ? "" : " (incomplete)";
    document
      .fontSize(10)
      .text(
        `${index + 1}. ${candidate.carrierName}: ${dkk(candidate.result.totalOre)} DKK${status}`,
      );
  });
  document.moveDown();
}

function writeLaneTable(
  document: PDFKit.PDFDocument,
  comparison: SeaComparison,
): void {
  const carriers = comparison.candidates.slice(0, MAX_CARRIER_COLUMNS);
  const width =
    (document.page.width - 2 * MARGIN - LABEL_WIDTH) /
    Math.max(carriers.length, 1);
  const row = (cells: string[], bold = false, marked = -1) => {
    if (document.y + ROW_HEIGHT > document.page.height - MARGIN) {
      document.addPage();
    }
    const top = document.y;
    document.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(8);
    cells.forEach((cell, index) => {
      const left =
        index === 0 ? MARGIN : MARGIN + LABEL_WIDTH + (index - 1) * width;
      document
        .font(bold || index === marked ? "Helvetica-Bold" : "Helvetica")
        .text(cell, left, top, {
          width: index === 0 ? LABEL_WIDTH - 6 : width - 6,
          align: index === 0 ? "left" : "right",
          lineBreak: false,
          ellipsis: true,
        });
    });
    document.y = top + ROW_HEIGHT;
  };
  document.x = MARGIN;
  row(["Origin", ...carriers.map((carrier) => carrier.carrierName)], true);
  for (const lane of comparison.lanes) {
    const totals = carriers.map(
      (carrier) =>
        carrier.result.lanes.find((item) => item.laneId === lane.id)
          ?.laneTotalOre ?? 0,
    );
    const priced = totals.filter((value) => value > 0);
    const best = priced.length ? Math.min(...priced) : -1;
    row(
      [
        `${lane.city}, ${lane.countryCode}`,
        ...totals.map((value) => (value > 0 ? dkk(value) : "-")),
      ],
      false,
      totals.findIndex((value) => value === best) + 1 || -1,
    );
  }
  if (comparison.candidates.length > MAX_CARRIER_COLUMNS) {
    document
      .moveDown()
      .fontSize(8)
      .text(
        `Only the ${MAX_CARRIER_COLUMNS} cheapest carriers are shown; the Excel export has all of them.`,
        MARGIN,
      );
  }
}

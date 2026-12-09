// Staff compare closed sea import bids per origin at the rate saved at close, then award.

import { useEffect, useState } from "react";
import {
  ApiError,
  downloadFile,
  postJson,
  saveBlob,
} from "../../../api/client";
import { ScrollFrame } from "../../../components/ScrollFrame";
import type { Locale } from "../../../i18n";
import { formatRate } from "../../exchange/exchangeRateFormat";
import type { TenderRecord } from "../tenderTypes";
import { loadSeaComparison } from "./seaApi";
import { seaCopy } from "./seaCopy";
import {
  cheapestPerLane,
  formatMoney,
  type SeaComparisonView,
} from "./seaHelpers";

export function SeaComparison({
  locale,
  record,
  onChanged,
}: {
  locale: Locale;
  record: TenderRecord;
  onChanged: (record: TenderRecord) => void;
}) {
  const t = seaCopy(locale);
  const tenderId = record.tender.id;
  const [view, setView] = useState<SeaComparisonView>();
  const [message, setMessage] = useState("");
  const fail = (error: unknown) =>
    setMessage(error instanceof ApiError ? error.message : t.invalid);

  useEffect(() => {
    loadSeaComparison(tenderId).then(setView, (error: unknown) =>
      setMessage(
        error instanceof ApiError ? error.message : seaCopy(locale).invalid,
      ),
    );
  }, [tenderId, locale]);

  async function award(carrierCompanyId: string) {
    try {
      onChanged(
        await postJson<TenderRecord>(`/api/tenders/${tenderId}/award`, {
          carrierCompanyId,
          reason: "",
          ifMatch: record.etag,
        }),
      );
    } catch (error) {
      fail(error);
    }
  }

  async function download(kind: "xlsx" | "pdf") {
    try {
      const path = kind === "pdf" ? "sea-comparison.pdf" : "sea-workbook";
      saveBlob(
        await downloadFile(`/api/tenders/${tenderId}/${path}`),
        `sea-import-${tenderId}.${kind}`,
      );
    } catch (error) {
      fail(error);
    }
  }

  if (!view) return message ? <p role="alert">{message}</p> : null;
  const cheapest = cheapestPerLane(view);
  const winner = record.tender.awardedCarrierCompanyId;
  return (
    <section className="comparison-panel" aria-labelledby="sea-comparison">
      <h3 id="sea-comparison">
        {t.rateUsed}: {formatRate(view.rateTenThousandths, locale)}
      </h3>
      <div className="comparison-actions">
        <button
          className="button button-secondary"
          type="button"
          onClick={() => void download("xlsx")}
        >
          {t.download}
        </button>
        <button
          className="button button-secondary"
          type="button"
          onClick={() => void download("pdf")}
        >
          {t.downloadPdf}
        </button>
      </div>
      {message ? <p role="alert">{message}</p> : null}
      {view.candidates.length === 0 ? <p>{t.noBids}</p> : null}
      <TotalsTable
        view={view}
        t={t}
        locale={locale}
        winner={winner}
        canAward={record.tender.status === "closed"}
        onAward={(id) => void award(id)}
      />
      <LaneTable view={view} t={t} locale={locale} cheapest={cheapest} />
    </section>
  );
}

type TableProps = {
  view: SeaComparisonView;
  t: ReturnType<typeof seaCopy>;
  locale: Locale;
};

// One row per carrier: the grand total and, once the bids are closed, the award button.
function TotalsTable({
  view,
  t,
  locale,
  winner,
  canAward,
  onAward,
}: TableProps & {
  winner: string | null | undefined;
  canAward: boolean;
  onAward: (carrierCompanyId: string) => void;
}) {
  return (
    <table className="tender-table">
      <caption>{t.total}</caption>
      <tbody>
        {view.candidates.map((candidate) => (
          <tr key={candidate.carrierCompanyId}>
            <th scope="row">{candidate.carrierName}</th>
            <td>{formatMoney(candidate.result.totalOre, locale)}</td>
            <td>{candidate.result.complete ? t.complete : t.incomplete}</td>
            <td>
              {winner === candidate.carrierCompanyId ? (
                t.winner
              ) : canAward && candidate.result.complete ? (
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => onAward(candidate.carrierCompanyId)}
                >
                  {t.award}
                </button>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// One row per origin, one column per carrier, so a long list of origins stays one table.
function LaneTable({
  view,
  t,
  locale,
  cheapest,
}: TableProps & { cheapest: Map<string, string> }) {
  const money = (value: number | null | undefined) =>
    value == null || value <= 0 ? "–" : formatMoney(value, locale);
  return (
    <ScrollFrame className="sea-sheet-scroll">
      <table className="tender-table sea-compare">
        <caption>{t.lanes}</caption>
        <thead>
          <tr>
            <th scope="col">{t.city}</th>
            {view.candidates.map((candidate) => (
              <th key={candidate.carrierCompanyId} scope="col">
                {candidate.carrierName}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.lanes.map((lane) => (
            <tr key={lane.id}>
              <th scope="row">
                {lane.city}, {lane.countryCode}
              </th>
              {view.candidates.map((candidate) => {
                const result = candidate.result.lanes.find(
                  (item) => item.laneId === lane.id,
                );
                const best =
                  cheapest.get(lane.id) === candidate.carrierCompanyId;
                return (
                  <td
                    key={candidate.carrierCompanyId}
                    className={best ? "sea-compare-best" : undefined}
                    title={best ? t.cheapest : undefined}
                  >
                    {money(result?.laneTotalOre)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollFrame>
  );
}

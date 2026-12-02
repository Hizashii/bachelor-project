// Staff compare closed sea import bids per origin at the rate saved at close, then award.

import { useEffect, useState } from "react";
import {
  ApiError,
  downloadFile,
  postJson,
  saveBlob,
} from "../../../api/client";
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

  async function download() {
    try {
      saveBlob(
        await downloadFile(`/api/tenders/${tenderId}/sea-workbook`),
        `sea-import-${tenderId}.xlsx`,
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
          onClick={() => void download()}
        >
          {t.download}
        </button>
      </div>
      {message ? <p role="alert">{message}</p> : null}
      {view.candidates.length === 0 ? <p>{t.noBids}</p> : null}
      {view.lanes.map((lane) => (
        <table className="tender-table" key={lane.id}>
          <caption>
            {lane.city}, {lane.countryCode}
          </caption>
          <thead>
            <tr>
              <th scope="col">{t.carrier}</th>
              <th scope="col">{t.qty20}</th>
              <th scope="col">{t.qty40dc}</th>
              <th scope="col">{t.qty40hc}</th>
              <th scope="col">{t.qtyLcl}</th>
              <th scope="col">{t.total}</th>
            </tr>
          </thead>
          <tbody>
            {view.candidates.map((candidate) => {
              const result = candidate.result.lanes.find(
                (item) => item.laneId === lane.id,
              );
              const money = (value: number | null | undefined) =>
                value == null ? "–" : formatMoney(value, locale);
              return (
                <tr key={candidate.carrierCompanyId}>
                  <th scope="row">
                    {candidate.carrierName}
                    {cheapest.get(lane.id) === candidate.carrierCompanyId ? (
                      <> ({t.cheapest})</>
                    ) : null}
                  </th>
                  <td>{money(result?.totalOre.dc20)}</td>
                  <td>{money(result?.totalOre.dc40)}</td>
                  <td>{money(result?.totalOre.hc40)}</td>
                  <td>{money(result?.totalOre.lcl)}</td>
                  <td>{money(result?.laneTotalOre)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ))}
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
                ) : record.tender.status === "closed" &&
                  candidate.result.complete ? (
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => void award(candidate.carrierCompanyId)}
                  >
                    {t.award}
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

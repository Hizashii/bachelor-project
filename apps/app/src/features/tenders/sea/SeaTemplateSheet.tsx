// The sea import price template inside a tender. The left side (origins and quantities) is
// for S&A staff; the right side (prices, charges and totals) is for the carriers.

import type { SeaLane } from "@freight-desk/shared";
import { useState } from "react";
import type { UserRole } from "../../../auth/auth";
import { ScrollFrame } from "../../../components/ScrollFrame";
import type { Locale } from "../../../i18n";
import { formatRate } from "../../exchange/exchangeRateFormat";
import { SeaLeftCells } from "./SeaLeftCells";
import { SeaRightCells } from "./SeaRightCells";
import { SeaSheetTabs, type SeaTab } from "./SeaSheetTabs";
import { SeaTemplateUpload } from "./SeaTemplateUpload";
import { type SeaText, seaCopy } from "./seaCopy";
import { countryOptions, formatMoney } from "./seaHelpers";
import { useSeaCarrierView } from "./useSeaCarrierView";
import { type LaneRow, useSeaLaneRows } from "./useSeaLaneRows";
import { CHARGE_FIELDS, useSeaPrices } from "./useSeaPrices";
import { useSeaRate } from "./useSeaRate";

type Props = {
  locale: Locale;
  tenderId: string;
  userRole: UserRole;
  status: string;
};

const toLane = (row: LaneRow): SeaLane => ({
  id: row.id ?? "",
  countryCode: row.countryCode,
  city: row.city,
  quantities: {
    dc20: Number(row.dc20) || 0,
    dc40: Number(row.dc40) || 0,
    hc40: Number(row.hc40) || 0,
    lclCbm: Number(row.lclCbm) || 0,
  },
});

export function SeaTemplateSheet({
  locale,
  tenderId,
  userRole,
  status,
}: Props) {
  const t = seaCopy(locale);
  const [tab, setTab] = useState<SeaTab>("origins");
  const isCarrier = userRole === "carrier";
  // Only a master account chooses the countries and cities.
  const editLanes = userRole === "master" && status === "draft";
  const editPrices = isCarrier && status === "open";
  const lanes = useSeaLaneRows(tenderId, t);
  const rate = useSeaRate(tenderId, t.rateInvalid);
  const prices = useSeaPrices(
    tenderId,
    lanes.rows.filter((row) => row.id).map(toLane),
    rate.rate?.dkkPerUsdTenThousandths ?? null,
    isCarrier,
    t,
  );
  const bidsClosed = status === "closed" || status === "awarded";
  const carrierView = useSeaCarrierView(tenderId, !isCarrier && bidsClosed);
  const shown = isCarrier ? prices : carrierView.prices;
  const countries = countryOptions(locale);
  const canSetRate = userRole === "master" && status !== "closed";

  return (
    <section className="white-card sea-sheet-card" aria-labelledby="sea-sheet">
      <h2 id="sea-sheet">{t.sheetTitle}</h2>
      <RateBar locale={locale} editable={canSetRate} rate={rate} />
      {editLanes && !rate.rate ? <p role="alert">{t.rateMissing}</p> : null}
      {isCarrier ? (
        <MetaFields prices={prices} t={t} editable={editPrices} />
      ) : bidsClosed ? null : (
        <p className="price-method-hint">{t.sealedNote}</p>
      )}
      {editLanes || editPrices ? (
        <SeaTemplateUpload
          label={isCarrier ? t.uploadCarrier : t.uploadStaff}
          buttonLabel={t.chooseFile}
          onParsed={isCarrier ? prices.importTemplate : lanes.importTemplate}
          onError={isCarrier ? prices.setMessage : lanes.setMessage}
        />
      ) : null}
      {carrierView.candidates.length ? (
        <label className="field sea-carrier-pick">
          {t.showCarrier}
          <select
            value={carrierView.carrierId}
            onChange={(event) => carrierView.setCarrierId(event.target.value)}
          >
            {carrierView.candidates.map((item) => (
              <option key={item.carrierCompanyId} value={item.carrierCompanyId}>
                {item.carrierName}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <SeaSheetTabs t={t} tab={tab} onChange={setTab} />
      <p className="price-method-hint">
        {tab === "origins" ? t.leftSide : tab === "totals" ? "" : t.rightSide}
      </p>
      <ScrollFrame className="sea-sheet-scroll">
        <table className="sea-sheet" data-tab={tab}>
          <SheetHead t={t} />
          <tbody>
            {lanes.rows.map((row, index) => (
              <tr key={row.key}>
                <SeaLeftCells
                  t={t}
                  row={row}
                  editable={editLanes}
                  countries={countries}
                  duplicate={lanes.isDuplicate(index)}
                  canRemove={lanes.rows.length > 1}
                  state={lanes}
                />
                <SeaRightCells
                  t={t}
                  locale={locale}
                  row={row}
                  editable={editPrices && Boolean(row.id)}
                  visible={Boolean(shown)}
                  prices={shown ?? prices}
                />
              </tr>
            ))}
          </tbody>
          {shown?.result && tab === "totals" ? (
            <tfoot>
              <tr>
                <th colSpan={10}>{t.totalRow}</th>
                <td>{formatMoney(shown.result.totalOre, locale)}</td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </ScrollFrame>
      <SheetActions
        t={t}
        editLanes={editLanes}
        editPrices={editPrices}
        lanes={lanes}
        prices={prices}
      />
    </section>
  );
}

function SheetHead({ t }: { t: SeaText }) {
  const quantities = [t.qty20, t.qty40dc, t.qty40hc, t.qtyLcl];
  return (
    <thead>
      <tr>
        <th colSpan={2}>{t.groupPlace}</th>
        <th colSpan={5} className="sea-col-origins">
          {t.groupQty}
        </th>
        <th colSpan={4} className="sea-col-usd">
          {t.groupUsd}
        </th>
        <th colSpan={7} className="sea-col-charges">
          {t.charges}
        </th>
        <th colSpan={4} className="sea-col-totals">
          {t.groupPerUnit}
        </th>
        <th colSpan={5} className="sea-col-totals">
          {t.groupTotals}
        </th>
      </tr>
      <tr>
        <th>{t.country}</th>
        <th>{t.city}</th>
        {quantities.map((name) => (
          <th key={`q${name}`} className="sea-col-origins">
            {name}
          </th>
        ))}
        <th className="sea-col-origins" />
        {[t.qty20, t.qty40dc, t.qty40hc, t.usdLcl].map((name) => (
          <th key={`u${name}`} className="sea-col-usd">
            {name}
          </th>
        ))}
        {CHARGE_FIELDS.map((key) => (
          <th key={key} className="sea-col-charges">
            {t[key]}
          </th>
        ))}
        {[...quantities, ...quantities, t.laneTotal].map((name, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the names repeat and the order never changes
          <th key={`t${index}`} className="sea-col-totals">
            {name}
          </th>
        ))}
      </tr>
    </thead>
  );
}

function RateBar({
  locale,
  editable,
  rate,
}: {
  locale: Locale;
  editable: boolean;
  rate: ReturnType<typeof useSeaRate>;
}) {
  const t = seaCopy(locale);
  const [value, setValue] = useState("");
  const current = rate.rate?.dkkPerUsdTenThousandths;
  return (
    <div className="sea-rate-bar">
      <span>{t.rateUsed}:</span>
      <strong>{current ? formatRate(current, locale) : t.rateNone}</strong>
      {editable ? (
        <>
          <input
            aria-label={t.rateUsed}
            inputMode="decimal"
            value={value}
            placeholder={locale === "da" ? "7,3000" : "7.3000"}
            onChange={(event) => setValue(event.target.value)}
          />
          <button
            className="button button-secondary"
            type="button"
            onClick={() => void rate.save(value).then(() => setValue(""))}
          >
            {t.rateSave}
          </button>
        </>
      ) : null}
      {rate.message ? <span role="alert">{rate.message}</span> : null}
    </div>
  );
}

function MetaFields({
  prices,
  t,
  editable,
}: {
  prices: ReturnType<typeof useSeaPrices>;
  t: SeaText;
  editable: boolean;
}) {
  const fields = [
    ["carrierName", t.carrierName],
    ["frequency", t.frequency],
    ["transit", t.transit],
  ] as const;
  return (
    <div className="sea-grid">
      {fields.map(([key, name]) => (
        <label key={key} className="field">
          {name}
          <input
            disabled={!editable}
            value={prices.meta[key]}
            maxLength={200}
            onChange={(event) =>
              prices.setMeta({ ...prices.meta, [key]: event.target.value })
            }
          />
        </label>
      ))}
    </div>
  );
}

function SheetActions({
  t,
  editLanes,
  editPrices,
  lanes,
  prices,
}: {
  t: SeaText;
  editLanes: boolean;
  editPrices: boolean;
  lanes: ReturnType<typeof useSeaLaneRows>;
  prices: ReturnType<typeof useSeaPrices>;
}) {
  return (
    <>
      {editLanes ? (
        <div className="comparison-actions">
          <button
            className="button button-secondary"
            type="button"
            onClick={lanes.add}
          >
            {t.addLane}
          </button>
          <button
            className="button button-secondary"
            type="button"
            onClick={lanes.addStandardPorts}
          >
            {t.standardPorts}
          </button>
          <button
            className="button button-primary"
            type="button"
            onClick={() => void lanes.save()}
          >
            {t.saveLanes}
          </button>
        </div>
      ) : null}
      {editPrices ? (
        <button
          className="button button-primary"
          type="button"
          onClick={() => void prices.submit()}
        >
          {t.submit}
        </button>
      ) : null}
      {lanes.message || prices.message ? (
        <p role="status">{lanes.message || prices.message}</p>
      ) : null}
    </>
  );
}

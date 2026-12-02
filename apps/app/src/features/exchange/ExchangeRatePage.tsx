// The shared DKK per USD exchange rate used to price sea imports. Everyone signed in sees it;
// only an admin (master) can change it.

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { ApiError, apiFetch } from "../../api/client";
import type { UserRole } from "../../auth/auth";
import {
  ActionBar,
  EmptyState,
  Field,
  PageHeader,
  TableFrame,
} from "../../components/OperationalUI";
import type { Locale } from "../../i18n";
import { getCopy } from "../../i18n";
import "../operational.css";
import { formatRate, parseRate } from "./exchangeRateFormat";

export type ExchangeRate = {
  revision: number;
  dkkPerUsdTenThousandths: number;
  updatedAtUtc: string;
  updatedByUserId: string;
  history: {
    revision: number;
    from: number | null;
    to: number;
    changedAtUtc: string;
  }[];
};

export function ExchangeRatePage({
  locale,
  role,
}: {
  locale: Locale;
  role: UserRole;
}) {
  const copy = getCopy(locale);
  const [rate, setRate] = useState<ExchangeRate | null>();
  const [value, setValue] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setRate(await apiFetch<ExchangeRate | null>("/api/exchange-rate"));
      setMessage("");
    } catch {
      setMessage(copy.requestFailed);
    }
  }, [copy.requestFailed]);
  useEffect(() => void load(), [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseRate(value);
    if (parsed === null) {
      setMessage(copy.exchangeRateInvalid);
      return;
    }
    setSaving(true);
    try {
      setRate(
        await apiFetch<ExchangeRate>("/api/exchange-rate", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            dkkPerUsdTenThousandths: parsed,
            expectedRevision: rate?.revision ?? 0,
          }),
        }),
      );
      setValue("");
      setMessage(copy.exchangeRateSaved);
    } catch (error) {
      setMessage(
        error instanceof ApiError ? error.message : copy.requestFailed,
      );
      if (error instanceof ApiError && error.status === 409) await load();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="screen exchange-screen">
      <PageHeader
        title={copy.exchangeRate}
        description={copy.exchangeRateIntro}
      />
      {message ? (
        <p className="tender-message" role="status">
          {message}
        </p>
      ) : null}
      {rate === undefined ? (
        <p aria-live="polite">{copy.tenderLoading}</p>
      ) : rate === null ? (
        <EmptyState
          title={copy.exchangeRateNotSet}
          description={copy.exchangeRateNotSetHelp}
        />
      ) : (
        <section className="white-card" aria-labelledby="rate-current">
          <h2 id="rate-current">{copy.exchangeRateCurrent}</h2>
          <p className="rate-value">
            <strong>{formatRate(rate.dkkPerUsdTenThousandths, locale)}</strong>
          </p>
          <p>
            {copy.exchangeRateChanged}{" "}
            {new Date(rate.updatedAtUtc).toLocaleString(locale)}
          </p>
        </section>
      )}
      {role === "master" ? (
        <form className="white-card" onSubmit={save} noValidate>
          <Field label={copy.exchangeRateNew} htmlFor="exchange-rate-input">
            <input
              id="exchange-rate-input"
              inputMode="decimal"
              autoComplete="off"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={locale === "da" ? "7,3000" : "7.3000"}
            />
          </Field>
          <ActionBar>
            <button
              className="button button-primary"
              type="submit"
              disabled={saving}
            >
              {copy.exchangeRateSave}
            </button>
          </ActionBar>
        </form>
      ) : (
        <p>{copy.exchangeRateReadOnly}</p>
      )}
      {rate?.history.length ? (
        <TableFrame ariaLabel={copy.exchangeRateHistory}>
          <table className="tender-table">
            <caption>{copy.exchangeRateHistory}</caption>
            <thead>
              <tr>
                <th scope="col">{copy.exchangeRateWhen}</th>
                <th scope="col">{copy.exchangeRateFrom}</th>
                <th scope="col">{copy.exchangeRateTo}</th>
              </tr>
            </thead>
            <tbody>
              {[...rate.history].reverse().map((entry) => (
                <tr key={entry.revision}>
                  <td>{new Date(entry.changedAtUtc).toLocaleString(locale)}</td>
                  <td>
                    {entry.from === null ? "–" : formatRate(entry.from, locale)}
                  </td>
                  <td>{formatRate(entry.to, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableFrame>
      ) : null}
    </div>
  );
}

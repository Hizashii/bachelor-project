import type { DeliveryType } from "@freight-desk/shared";
import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { NavLink, useNavigate } from "react-router";
import { ApiError, apiFetch } from "../../api/client";
import { ActionBar, Field, PageHeader } from "../../components/OperationalUI";
import type { Locale } from "../../i18n";
import { getCopy } from "../../i18n";
import {
  draftInputOf,
  emptyTenderDraft,
  pickOption,
  shipmentBases,
  type TenderDraftValues,
  type TenderRecord,
  tenderCurrencies,
  transportModes,
} from "./tenderTypes";

type TenderFormProps = { locale: Locale; tenderId?: string };
type FieldErrors = Partial<Record<keyof TenderDraftValues, string>>;

export function TenderForm({ locale, tenderId }: TenderFormProps) {
  const copy = getCopy(locale);
  const navigate = useNavigate();
  const editing = Boolean(tenderId);
  const [values, setValues] = useState(emptyTenderDraft);
  const [etag, setEtag] = useState<string>();
  const [loading, setLoading] = useState(editing);
  const [locked, setLocked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  useEffect(() => {
    if (tenderId)
      void loadTender(
        tenderId,
        setValues,
        setEtag,
        setError,
        setLoading,
        copy.tenderLoadError,
        setLocked,
      );
  }, [tenderId, copy.tenderLoadError]);

  function update<K extends keyof TenderDraftValues>(
    key: K,
    value: TenderDraftValues[K],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: undefined }));
    setError(undefined);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors = validate(values, locale);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setSaving(true);
    setError(undefined);
    try {
      const body = JSON.stringify({
        draft: draftInputOf(values),
        ...(etag ? { ifMatch: etag } : {}),
      });
      const result = editing
        ? await apiFetch<TenderRecord>(`/api/tenders/${tenderId}/draft`, {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body,
          })
        : await apiFetch<TenderRecord>("/api/tenders", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body,
          });
      navigate(`/tenders/${result.tender.id}`);
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.status === 409
          ? copy.tenderConflict
          : copy.tenderSaveError,
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading)
    return <p className="screen tender-loading">{copy.tenderLoading}</p>;

  return (
    <div className="screen tender-form-screen">
      <PageHeader
        title={editing ? copy.editTender : copy.newTender}
        description={copy.newTenderDescription}
        action={
          <NavLink
            className="button button-secondary"
            to={tenderId ? `/tenders/${tenderId}` : "/tenders"}
          >
            {copy.backToTenders}
          </NavLink>
        }
      />
      {error ? (
        <div className="tender-message error" role="alert">
          <span>{error}</span>
          {editing && error === copy.tenderConflict ? (
            <button
              className="text-link"
              type="button"
              onClick={() =>
                void loadTender(
                  tenderId,
                  setValues,
                  setEtag,
                  setError,
                  setLoading,
                  copy.tenderLoadError,
                  setLocked,
                )
              }
            >
              {copy.reloadTender}
            </button>
          ) : null}
        </div>
      ) : null}
      <form className="white-card tender-form" onSubmit={submit} noValidate>
        <div className="tender-form-grid">
          <Field label={copy.transportMode} htmlFor="tender-transport-mode">
            <select
              id="tender-transport-mode"
              disabled={locked}
              value={values.transportMode ?? "road"}
              onChange={(event) =>
                update(
                  "transportMode",
                  pickOption(transportModes, event.target.value) ?? "road",
                )
              }
            >
              {transportModes.map((mode) => (
                <option key={mode} value={mode}>
                  {copy.transportModes[mode]}
                </option>
              ))}
            </select>
          </Field>
          {values.transportMode !== "road" ? null : (
            <Field label={copy.deliveryType} htmlFor="tender-delivery-type">
              <select
                id="tender-delivery-type"
                disabled={locked}
                value={values.deliveryType ?? ""}
                aria-invalid={Boolean(fieldErrors.deliveryType)}
                aria-describedby={
                  fieldErrors.deliveryType
                    ? "tender-delivery-type-error"
                    : undefined
                }
                onChange={(event) =>
                  update(
                    "deliveryType",
                    event.target.value === ""
                      ? null
                      : (event.target.value as DeliveryType),
                  )
                }
              >
                <option value="">{copy.chooseDeliveryType}</option>
                <option value="express">{copy.express}</option>
                <option value="economy">{copy.economy}</option>
              </select>
              {fieldErrors.deliveryType ? (
                <span className="field-error" id="tender-delivery-type-error">
                  {fieldErrors.deliveryType}
                </span>
              ) : null}
            </Field>
          )}
          <TenderField
            id="tender-name"
            label={copy.tenderName}
            value={values.name}
            error={fieldErrors.name}
            onChange={(value) => update("name", value)}
          />
          <TenderField
            id="customer-reference"
            label={copy.customerReference}
            value={values.customerReference}
            error={fieldErrors.customerReference}
            onChange={(value) => update("customerReference", value)}
          />
          <TenderField
            id="display-time-zone"
            label={copy.displayTimeZone}
            value={values.displayTimeZone}
            error={fieldErrors.displayTimeZone}
            onChange={(value) => update("displayTimeZone", value)}
            placeholder="Europe/Copenhagen"
          />
          <Field label={copy.currency} htmlFor="tender-currency">
            <select
              id="tender-currency"
              disabled={locked}
              value={values.currency}
              aria-invalid={Boolean(fieldErrors.currency)}
              aria-describedby={
                fieldErrors.currency ? "tender-currency-error" : undefined
              }
              onChange={(event) =>
                update(
                  "currency",
                  pickOption(tenderCurrencies, event.target.value) ?? "",
                )
              }
            >
              <option value="">{copy.chooseCurrency}</option>
              {tenderCurrencies.map((currency) => (
                <option key={currency} value={currency}>
                  {currency}
                </option>
              ))}
            </select>
            {fieldErrors.currency ? (
              <span className="field-error" id="tender-currency-error">
                {fieldErrors.currency}
              </span>
            ) : null}
          </Field>
          {values.transportMode === "sea" ? null : (
            <>
              <Field label={copy.shipmentBasis} htmlFor="tender-shipment-basis">
                <select
                  id="tender-shipment-basis"
                  value={values.shipmentBasis ?? ""}
                  aria-invalid={Boolean(fieldErrors.shipmentBasis)}
                  aria-describedby={
                    fieldErrors.shipmentBasis
                      ? "tender-shipment-basis-error"
                      : undefined
                  }
                  onChange={(event) =>
                    update(
                      "shipmentBasis",
                      pickOption(shipmentBases, event.target.value),
                    )
                  }
                >
                  <option value="">{copy.chooseShipmentBasis}</option>
                  <option value="LDM">LDM</option>
                  <option value="CBM">CBM</option>
                  <option value="pallet">{copy.pallet}</option>
                </select>
                {fieldErrors.shipmentBasis ? (
                  <span
                    className="field-error"
                    id="tender-shipment-basis-error"
                  >
                    {fieldErrors.shipmentBasis}
                  </span>
                ) : null}
              </Field>
            </>
          )}
          <TenderField
            id="tender-round-number"
            label={copy.round}
            value={String(values.roundNumber ?? 1)}
            error={fieldErrors.roundNumber}
            onChange={(value) => update("roundNumber", Number(value))}
          />
          <Field
            label={`${copy.deadline} (${copy.optional})`}
            htmlFor="tender-deadline"
          >
            <input
              id="tender-deadline"
              type="datetime-local"
              value={dateInputOf(values.deadlineUtc)}
              onChange={(event) =>
                update("deadlineUtc", dateUtcOf(event.target.value))
              }
            />
          </Field>
        </div>
        <p className="inline-note">{copy.tenderUnassignedNotice}</p>
        {locked ? (
          <p className="inline-note">{copy.tenderStructureLocked}</p>
        ) : null}
        <ActionBar>
          <button
            className="button button-primary"
            type="submit"
            disabled={saving}
          >
            {saving
              ? copy.savingTender
              : editing
                ? copy.saveChanges
                : copy.createTenderAction}
          </button>
        </ActionBar>
      </form>
    </div>
  );
}

function TenderField({
  id,
  label,
  value,
  error,
  onChange,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const errorId = `${id}-error`;
  return (
    <Field label={label} htmlFor={id}>
      <input
        id={id}
        value={value}
        placeholder={placeholder}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? (
        <span className="field-error" id={errorId}>
          {error}
        </span>
      ) : null}
    </Field>
  );
}

function validate(values: TenderDraftValues, locale: Locale): FieldErrors {
  const required = locale === "da" ? "Udfyld feltet." : "Complete this field.";
  return {
    ...(values.shipmentBasis || values.transportMode === "sea"
      ? {}
      : {
          shipmentBasis:
            locale === "da"
              ? "Vaelg LDM, CBM eller pallet."
              : "Choose LDM, CBM, or pallet.",
        }),
    ...(values.transportMode !== "road" || values.deliveryType
      ? {}
      : {
          deliveryType:
            locale === "da"
              ? "Vælg express eller economy."
              : "Choose express or economy.",
        }),
    ...(values.name.trim() ? {} : { name: required }),
    ...(values.customerReference.trim() ? {} : { customerReference: required }),
    ...(values.displayTimeZone.trim() ? {} : { displayTimeZone: required }),
    ...(values.currency
      ? {}
      : {
          currency: locale === "da" ? "Vælg en valuta." : "Choose a currency.",
        }),
    ...(Number.isInteger(values.roundNumber) &&
    values.roundNumber !== undefined &&
    values.roundNumber > 0
      ? {}
      : {
          roundNumber:
            locale === "da"
              ? "Runden skal være et positivt heltal."
              : "Round must be a positive whole number.",
        }),
  };
}

function dateInputOf(value: string | null | undefined): string {
  return value ? value.slice(0, 16) : "";
}

function dateUtcOf(value: string): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.valueOf()) ? null : parsed.toISOString();
}

async function loadTender(
  id: string | undefined,
  setValues: (value: TenderDraftValues) => void,
  setEtag: (value: string) => void,
  setError: (value: string | undefined) => void,
  setLoading: (value: boolean) => void,
  loadError: string,
  setLocked: (value: boolean) => void,
) {
  if (!id) return;
  setLoading(true);
  try {
    const result = await apiFetch<TenderRecord>(`/api/tenders/${id}`);
    setValues({
      name: result.tender.name,
      customerReference: result.tender.customerReference,
      displayTimeZone: result.tender.displayTimeZone,
      currency: result.tender.currency,
      deliveryType: result.tender.deliveryType ?? null,
      transportMode: result.tender.transportMode ?? "road",
      roundNumber: result.tender.roundNumber ?? 1,
      deadlineUtc: result.tender.deadlineUtc,
      shipmentBasis: result.tender.shipmentBasis,
    });
    setEtag(result.etag);
    setLocked(result.tender.status !== "draft");
    setError(undefined);
  } catch {
    setError(loadError);
  } finally {
    setLoading(false);
  }
}

import type { PriceShipment } from "@freight-desk/shared";
import { useState } from "react";
import { ActionBar, Field } from "../../components/OperationalUI";
import type { Copy, Locale } from "../../i18n";
import { countryOptions } from "../tenders/sea/seaHelpers";
import type { ComparisonCurrency } from "./compareApi";

type InputChange = { currentTarget: HTMLInputElement };
export type ComparisonMeasurement = "kg" | "pallet" | "ldm" | "cbm";
export type ComparisonFields = {
  origin: string;
  originCountry: string;
  destination: string;
  destinationCountry: string;
  date: string;
  measurement: ComparisonMeasurement;
  quantity: string;
  currency: ComparisonCurrency;
};

const today = () => new Date().toISOString().slice(0, 10);

function toNumber(text: string): number | null {
  const value = Number(text.replace(",", "."));
  return text.trim() !== "" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

export function shipmentOf(fields: ComparisonFields): PriceShipment {
  const quantity = toNumber(fields.quantity);
  return {
    originPostcode: fields.origin.trim() || null,
    destinationPostcode: fields.destination.trim() || null,
    originCountry: fields.originCountry,
    destinationCountry: fields.destinationCountry,
    date: fields.date,
    weightKg: fields.measurement === "kg" ? quantity : null,
    pallets: fields.measurement === "pallet" ? quantity : null,
    loadingMeters: fields.measurement === "ldm" ? quantity : null,
    cubicMeters: fields.measurement === "cbm" ? quantity : null,
  };
}

type ShipmentFormProps = {
  copy: Copy;
  locale: Locale;
  busy: boolean;
  onCompare: (shipment: PriceShipment, currency: ComparisonCurrency) => void;
};

export function ShipmentForm({
  copy,
  locale,
  busy,
  onCompare,
}: ShipmentFormProps) {
  const [fields, setFields] = useState<ComparisonFields>({
    origin: "",
    originCountry: "DK",
    destination: "",
    destinationCountry: "DK",
    date: today(),
    measurement: "kg",
    quantity: "",
    currency: "DKK",
  });
  const field = (
    name: "origin" | "destination" | "date",
    label: string,
    type = "text",
  ) => (
    <Field label={label} htmlFor={`shipment-${name}`}>
      <input
        id={`shipment-${name}`}
        type={type}
        value={fields[name]}
        inputMode={type === "text" ? "decimal" : undefined}
        onChange={(event: InputChange) =>
          setFields({ ...fields, [name]: event.currentTarget.value })
        }
      />
    </Field>
  );

  const countries = countryOptions(locale);
  const countryField = (
    name: "originCountry" | "destinationCountry",
    label: string,
  ) => (
    <Field label={label} htmlFor={`shipment-${name}`}>
      <select
        id={`shipment-${name}`}
        value={fields[name]}
        onChange={(event) =>
          setFields({ ...fields, [name]: event.currentTarget.value })
        }
      >
        {countries.map((country) => (
          <option key={country.code} value={country.code}>
            {country.name}
          </option>
        ))}
      </select>
    </Field>
  );

  return (
    <section
      className="white-card shipment-form"
      aria-label={copy.shipmentTitle}
    >
      <h2>{copy.shipmentTitle}</h2>
      <div className="terms-grid">
        {countryField("originCountry", copy.originCountry)}
        {field("origin", copy.originPostcode)}
        {countryField("destinationCountry", copy.destinationCountry)}
        {field("destination", copy.destinationPostcode)}
        {field("date", copy.collectionDate, "date")}
        <Field label={copy.compareMeasurement} htmlFor="shipment-measurement">
          <select
            id="shipment-measurement"
            value={fields.measurement}
            onChange={(event) =>
              setFields({
                ...fields,
                measurement: event.currentTarget.value as ComparisonMeasurement,
              })
            }
          >
            <option value="kg">{copy.calcWeight}</option>
            <option value="pallet">{copy.calcPallets}</option>
            <option value="ldm">{copy.calcLdm}</option>
            <option value="cbm">{copy.calcCbm}</option>
          </select>
        </Field>
        <Field
          label={quantityLabel(fields.measurement, copy)}
          htmlFor="shipment-quantity"
        >
          <input
            id="shipment-quantity"
            value={fields.quantity}
            inputMode="decimal"
            onChange={(event: InputChange) =>
              setFields({ ...fields, quantity: event.currentTarget.value })
            }
          />
        </Field>
        <Field label={copy.compareCurrency} htmlFor="shipment-currency">
          <select
            id="shipment-currency"
            value={fields.currency}
            onChange={(event) =>
              setFields({
                ...fields,
                currency: event.currentTarget.value as ComparisonCurrency,
              })
            }
          >
            <option value="USD">USD</option>
            <option value="DKK">DKK</option>
            <option value="EUR">EUR</option>
          </select>
        </Field>
      </div>
      <ActionBar>
        <button
          className="button button-primary"
          type="button"
          disabled={busy}
          onClick={() => onCompare(shipmentOf(fields), fields.currency)}
        >
          {busy ? copy.comparing : copy.runComparison}
        </button>
      </ActionBar>
      <p className="inline-note">{copy.compareCurrencyHint}</p>
      <p className="inline-note">{copy.compareScopeNote}</p>
    </section>
  );
}

function quantityLabel(measurement: ComparisonMeasurement, copy: Copy): string {
  return {
    kg: copy.calcWeight,
    pallet: copy.calcPallets,
    ldm: copy.calcLdm,
    cbm: copy.calcCbm,
  }[measurement];
}

import {
  parseMinorUnits,
  type Tariff,
  type TariffValidation,
  type TariffZone,
} from "@freight-desk/shared";
import type { Copy } from "../../i18n";
import { StepHeading } from "./StepHeading";
import { type EditorState, rateKey } from "./tariffDraft.ts";
import type { EditorAction } from "./tariffReducer.ts";

type InputChange = { currentTarget: HTMLInputElement };
type KeyPress = {
  key: string;
  preventDefault: () => void;
  currentTarget: HTMLInputElement;
};

const ARROW_STEP: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };

// Arrow up and down move to the same column in the next row, like a spreadsheet.
function moveFocus(event: KeyPress) {
  const step = ARROW_STEP[event.key];
  if (step === undefined) return;
  const { row, col } = event.currentTarget.dataset;
  const grid = event.currentTarget.closest(".price-card");
  const next = grid?.querySelector<HTMLInputElement>(
    `input[data-row="${Number(row) + step}"][data-col="${col}"]`,
  );
  if (!next) return;
  event.preventDefault();
  next.focus();
}

type PriceStepProps = {
  copy: Copy;
  state: EditorState;
  tariff: Tariff;
  validation: TariffValidation;
  unitLabel: string;
  dispatch: (action: EditorAction) => void;
};

export function PriceStep({
  copy,
  state,
  tariff,
  validation,
  unitLabel,
  dispatch,
}: PriceStepProps) {
  return (
    <section className="portal-step">
      <StepHeading
        number="3"
        title={`${copy.pricesStep} ${unitLabel}`}
        hint={copy.pricesHint}
      />
      <div className="price-zone-list">
        {tariff.zones.map((zone) => (
          <ZonePriceCard
            copy={copy}
            key={zone.id}
            state={state}
            tariff={tariff}
            validation={validation}
            zone={zone}
            dispatch={dispatch}
          />
        ))}
      </div>
    </section>
  );
}

type ZonePriceCardProps = {
  copy: Copy;
  state: EditorState;
  tariff: Tariff;
  validation: TariffValidation;
  zone: TariffZone;
  dispatch: (action: EditorAction) => void;
};

function ZonePriceCard({
  copy,
  state,
  tariff,
  validation,
  zone,
  dispatch,
}: ZonePriceCardProps) {
  const brackets = zone.weightBrackets ?? tariff.brackets;
  const limits = state.limitsByZone[zone.id] ?? state.limits;
  const currency = zone.currency ?? tariff.currency;
  const columns = "minmax(9.5rem, 1fr) minmax(9rem, 1fr) 5rem";
  const bandErrors = validation.errors.filter(
    (error) =>
      isBandError(error.code) &&
      (!("zoneId" in error) || error.zoneId === zone.id),
  );

  return (
    <div className="price-card white-card">
      <div className="price-zone-heading">
        <strong>{zone.name}</strong>
        <span>{currency}</span>
      </div>
      <p className="price-method-hint">{copy.methodHints[tariff.method]}</p>
      {bandErrors.length > 0 ? (
        <p className="upload-error price-zone-error" role="alert">
          {bandErrorMessage(copy, bandErrors[0]?.code ?? "invalid")}
        </p>
      ) : null}
      <div
        className="price-grid-row price-grid-header"
        style={{ gridTemplateColumns: columns }}
      >
        <span>{copy.upTo}</span>
        <span>{currency}</span>
        <span className="sr-only">{copy.removeRow}</span>
      </div>
      {brackets.map((bracket, rowIndex) => {
        const key = rateKey(zone.id, rowIndex);
        const text = state.rates[key] ?? "";
        const invalid = text.trim() !== "" && parseMinorUnits(text) === null;
        const upperLimit = limits[rowIndex] ?? "";
        return (
          <div
            className="price-grid-row"
            style={{ gridTemplateColumns: columns }}
            // A band is identified by its position: its lower limit is the band above it.
            // biome-ignore lint/suspicious/noArrayIndexKey: bands have no other id
            key={rowIndex}
          >
            <input
              className="band-limit"
              aria-label={`${zone.name} ${copy.upTo} ${rowIndex + 1}`}
              placeholder={copy.openEnded}
              value={upperLimit}
              onChange={(event: InputChange) =>
                dispatch({
                  type: "limit",
                  zoneId: zone.id,
                  index: rowIndex,
                  value: event.currentTarget.value,
                })
              }
            />
            <input
              data-row={rowIndex}
              data-col="0"
              aria-label={`${zone.name} ${bracket.from}–${bracket.to ?? "∞"} ${currency}`}
              aria-invalid={invalid}
              className={invalid ? "cell-invalid" : ""}
              inputMode="decimal"
              value={text}
              onKeyDown={moveFocus}
              onChange={(event: InputChange) =>
                dispatch({
                  type: "rate",
                  key,
                  value: event.currentTarget.value,
                })
              }
            />
            <button
              className="text-link"
              type="button"
              disabled={brackets.length === 1}
              onClick={() =>
                dispatch({
                  type: "removeBracket",
                  zoneId: zone.id,
                  index: rowIndex,
                })
              }
            >
              {copy.removeRow}
            </button>
          </div>
        );
      })}
      <button
        className="button button-secondary add-row"
        type="button"
        onClick={() => dispatch({ type: "addBracket", zoneId: zone.id })}
      >
        + {copy.addBracket}
      </button>
    </div>
  );
}

function isBandError(code: string): boolean {
  return (
    code === "no_brackets" ||
    code === "bracket_must_start_at_zero" ||
    code === "bracket_gap_or_overlap" ||
    code === "bracket_not_increasing" ||
    code === "bracket_open_end_not_last"
  );
}

function bandErrorMessage(copy: Copy, code: string): string {
  if (code === "no_brackets") return copy.bandMissingError;
  if (code === "bracket_gap_or_overlap") return copy.bandRangeError;
  if (code === "bracket_open_end_not_last") return copy.bandEndError;
  return copy.bandOrderError;
}

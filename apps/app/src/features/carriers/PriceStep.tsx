import { parseMinorUnits, type Tariff, type TariffZone } from "@freight-desk/shared";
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
  unitLabel: string;
  dispatch: (action: EditorAction) => void;
};

export function PriceStep({
  copy,
  state,
  tariff,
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
  zone: TariffZone;
  dispatch: (action: EditorAction) => void;
};

function ZonePriceCard({
  copy,
  state,
  tariff,
  zone,
  dispatch,
}: ZonePriceCardProps) {
  const brackets = zone.weightBrackets ?? tariff.brackets;
  const limits = state.limitsByZone[zone.id] ?? state.limits;
  const currency = zone.currency ?? tariff.currency;
  const columns = "minmax(9.5rem, 1fr) minmax(9rem, 1fr) 5rem";

  return (
    <div className="price-card white-card">
      <div className="price-zone-heading">
        <strong>{zone.name}</strong>
        <span>{currency}</span>
      </div>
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
        const invalid =
          text.trim() !== "" && parseMinorUnits(text) === null;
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

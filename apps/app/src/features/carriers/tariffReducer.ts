// Every change a carrier can make to the tariff on screen, as one small pure function.
// Not for saving or validating: see useTariffEditor.ts.

import type { PricingMethod } from "@freight-desk/shared";
import { type EditorState, newZoneRow, type ZoneRow } from "./tariffDraft.ts";

export type EditorAction =
  | { type: "method"; method: PricingMethod }
  | {
      type: "zoneField";
      id: string;
      field: keyof Omit<ZoneRow, "id">;
      value: string;
    }
  | { type: "addZone" }
  | { type: "removeZone"; id: string }
  | { type: "limit"; zoneId?: string; index: number; value: string }
  | { type: "addBracket"; zoneId?: string }
  | { type: "removeBracket"; zoneId?: string; index: number }
  | { type: "rate"; key: string; value: string }
  | {
      type: "term";
      field: "fuelPercent" | "minimumCharge" | "effectiveFrom";
      value: string;
    }
  | { type: "replace"; state: EditorState };

const WEIGHT_METHODS: PricingMethod[] = ["per_100kg", "per_shipment"];
const WEIGHT_LIMITS = ["50", "100", "200", "300", ""];

function changeMethod(state: EditorState, method: PricingMethod): EditorState {
  const untouched = Object.keys(state.rates).length === 0;
  if (!untouched) return { ...state, method };
  const limits = WEIGHT_METHODS.includes(method) ? [...WEIGHT_LIMITS] : [""];
  const limitsByZone = Object.fromEntries(
    Object.keys(state.limitsByZone).map((zoneId) => [zoneId, [...limits]]),
  );
  return { ...state, method, limits, limitsByZone };
}

export function editorReducer(
  state: EditorState,
  action: EditorAction,
): EditorState {
  switch (action.type) {
    case "method":
      return changeMethod(state, action.method);
    case "zoneField":
      return {
        ...state,
        zoneRows: updateZoneRows(state.zoneRows, action),
      };
    case "addZone":
      return {
        ...state,
        zoneRows: [...state.zoneRows, newZoneRow(state.zoneRows.length + 1)],
      };
    case "removeZone":
      return {
        ...state,
        zoneRows: state.zoneRows.filter((row) => row.id !== action.id),
      };
    case "limit":
      if (action.zoneId) {
        const current = state.limitsByZone[action.zoneId] ?? state.limits;
        return {
          ...state,
          limitsByZone: {
            ...state.limitsByZone,
            [action.zoneId]: current.map((v, i) =>
              i === action.index ? action.value : v,
            ),
          },
        };
      }
      return {
        ...state,
        limits: state.limits.map((v, i) =>
          i === action.index ? action.value : v,
        ),
      };
    case "addBracket":
      if (action.zoneId) {
        return {
          ...state,
          limitsByZone: {
            ...state.limitsByZone,
            [action.zoneId]: [
              ...(state.limitsByZone[action.zoneId] ?? state.limits),
              "",
            ],
          },
        };
      }
      return { ...state, limits: [...state.limits, ""] };
    case "removeBracket":
      return removeBracket(state, action.index, action.zoneId);
    case "rate":
      return {
        ...state,
        rates: { ...state.rates, [action.key]: action.value },
      };
    case "term":
      return { ...state, [action.field]: action.value };
    case "replace":
      return action.state;
  }
}

function updateZoneRows(
  rows: ZoneRow[],
  action: Extract<EditorAction, { type: "zoneField" }>,
): ZoneRow[] {
  const target = rows.find((row) => row.id === action.id);
  if (!target) return rows;
  if (action.field !== "currency") {
    return rows.map((row) =>
      row.id === action.id ? { ...row, [action.field]: action.value } : row,
    );
  }
  return rows.map((row) =>
    row.name.trim() === target.name.trim()
      ? { ...row, currency: action.value }
      : row,
  );
}

// Rates of the removed band are dropped and the bands below it move up by one.
function removeBracket(
  state: EditorState,
  index: number,
  zoneId?: string,
): EditorState {
  const rates: Record<string, string> = {};
  for (const [key, value] of Object.entries(state.rates)) {
    const [rateZoneId = "", bracket = "0"] = key.split("|");
    const at = Number(bracket);
    if (zoneId && rateZoneId !== zoneId) {
      rates[key] = value;
      continue;
    }
    if (at === index) continue;
    rates[`${rateZoneId}|${at > index ? at - 1 : at}`] = value;
  }
  const limits = zoneId
    ? (state.limitsByZone[zoneId] ?? state.limits)
    : state.limits;
  const nextLimits = limits.filter((_, i) => i !== index);
  return {
    ...state,
    ...(zoneId
      ? { limitsByZone: { ...state.limitsByZone, [zoneId]: nextLimits } }
      : { limits: nextLimits }),
    rates,
  };
}

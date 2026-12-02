import type { SeaBidInput, SeaLane, SeaLaneInput } from "@freight-desk/shared";
import { apiFetch } from "../../../api/client";
import type { ExchangeRate } from "../../exchange/ExchangeRatePage";
import type { SeaComparisonView } from "./seaHelpers";

export type SeaLanes = { tenderId: string; revision: number; lanes: SeaLane[] };
export type SeaBidView = SeaBidInput & { versionNumber: number };

const JSON_HEADERS = { "content-type": "application/json" };

export const loadSeaLanes = (tenderId: string) =>
  apiFetch<SeaLanes | null>(`/api/tenders/${tenderId}/sea-lanes`);

export const saveSeaLanes = (
  tenderId: string,
  lanes: SeaLaneInput[],
  expectedRevision: number,
) =>
  apiFetch<SeaLanes>(`/api/tenders/${tenderId}/sea-lanes`, {
    method: "PUT",
    headers: JSON_HEADERS,
    body: JSON.stringify({ lanes, expectedRevision }),
  });

export const loadSeaBid = (tenderId: string) =>
  apiFetch<SeaBidView | null>(`/api/tenders/${tenderId}/sea-bid`);

export const saveSeaBid = (tenderId: string, bid: SeaBidInput) =>
  apiFetch<{ versionNumber: number }>(`/api/tenders/${tenderId}/sea-bid`, {
    method: "PUT",
    headers: JSON_HEADERS,
    body: JSON.stringify(bid),
  });

export const loadSeaComparison = (tenderId: string) =>
  apiFetch<SeaComparisonView>(`/api/tenders/${tenderId}/sea-comparison`);

export const loadRate = () =>
  apiFetch<ExchangeRate | null>("/api/exchange-rate");

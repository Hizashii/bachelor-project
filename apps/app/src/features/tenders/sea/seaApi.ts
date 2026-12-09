import type { SeaBidInput, SeaLane, SeaLaneInput } from "@freight-desk/shared";
import { apiFetch } from "../../../api/client";
import type { SeaComparisonView } from "./seaHelpers";

export type SeaLanes = { tenderId: string; revision: number; lanes: SeaLane[] };
export type ExchangeRate = {
  revision: number;
  dkkPerUsdTenThousandths: number;
  updatedAtUtc: string;
};
export type SeaTemplateView = {
  countryCode: string | null;
  vendorName: string;
  carrierName: string;
  departureFrequency: string;
  transitTime: string;
  rows: {
    countryCode: string | null;
    city: string;
    quantities: { dc20: number; dc40: number; hc40: number; lclCbm: number };
    usdCents: Record<"dc20" | "dc40" | "hc40" | "lcl", number | null>;
    charges: Record<string, number>;
  }[];
};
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

export const loadRate = (tenderId: string) =>
  apiFetch<ExchangeRate | null>(`/api/tenders/${tenderId}/exchange-rate`);

export const saveRate = (
  tenderId: string,
  dkkPerUsdTenThousandths: number,
  expectedRevision: number,
) =>
  apiFetch<ExchangeRate>(`/api/tenders/${tenderId}/exchange-rate`, {
    method: "PUT",
    headers: JSON_HEADERS,
    body: JSON.stringify({ dkkPerUsdTenThousandths, expectedRevision }),
  });

export const parseSeaTemplateFile = (file: File) =>
  apiFetch<SeaTemplateView>("/api/sea-template/parse", {
    method: "POST",
    headers: { "content-type": "application/octet-stream" },
    body: file,
  });

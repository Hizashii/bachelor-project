// Creates a tender from an Excel file. The file is read first, so a bad file leaves nothing behind.

import type { SeaLaneInput } from "@freight-desk/shared";
import { apiFetch, postJson } from "../../api/client";
import {
  parseSeaTemplateFile,
  type SeaTemplateView,
  saveSeaLanes,
} from "../tenders/sea/seaApi";

export type FileTenderKind = "express" | "economy" | "sea";

const TIME_ZONE = "Europe/Copenhagen";
const BINARY = { "content-type": "application/octet-stream" };
const JSON_TYPE = { "content-type": "application/json" };

type BasisCountries = { countries: unknown[] };

function draftFor(kind: FileTenderKind, name: string) {
  return {
    name,
    customerReference: name,
    displayTimeZone: TIME_ZONE,
    currency: "DKK",
    transportMode: kind === "sea" ? "sea" : "road",
    deliveryType: kind === "sea" ? null : kind,
  };
}

function lanesOf(parsed: SeaTemplateView): SeaLaneInput[] {
  return parsed.rows.map((row) => ({
    countryCode: (row.countryCode ?? parsed.countryCode ?? "") as string,
    city: row.city,
    quantities: row.quantities,
  }));
}

async function createDraft(kind: FileTenderKind, name: string) {
  const created = await postJson<{ tender: { id: string } }>("/api/tenders", {
    draft: draftFor(kind, name),
  });
  return created.tender.id;
}

async function createSeaTender(name: string, file: File): Promise<string> {
  const lanes = lanesOf(await parseSeaTemplateFile(file));
  if (lanes.some((lane) => !lane.countryCode)) {
    throw new Error("The file does not say which country the ports are in.");
  }
  const id = await createDraft("sea", name);
  await saveSeaLanes(id, lanes, 0);
  return id;
}

async function createBasisTender(
  kind: "express" | "economy",
  name: string,
  file: File,
): Promise<string> {
  const { countries } = await apiFetch<BasisCountries>(
    "/api/basis-template/parse",
    { method: "POST", headers: BINARY, body: file },
  );
  const id = await createDraft(kind, name);
  await apiFetch(`/api/tenders/${id}/basis`, {
    method: "PUT",
    headers: JSON_TYPE,
    body: JSON.stringify({ countries, revision: 0 }),
  });
  return id;
}

export function createTenderFromFile(
  kind: FileTenderKind,
  name: string,
  file: File,
): Promise<string> {
  return kind === "sea"
    ? createSeaTender(name, file)
    : createBasisTender(kind, name, file);
}

export function titleFromFileName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "").trim();
}

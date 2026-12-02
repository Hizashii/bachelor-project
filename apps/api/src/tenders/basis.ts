// The shipment basis of a tender: how many shipments go to each country in each weight band,
// and what share of them travel economy. It mirrors columns E and J of the express workbook.
// Staff only. Every save is a new numbered file, so an old revision is never overwritten.

import { z } from "zod";
import type { AccessContext } from "../auth/permissions.ts";
import { CONSULTANCY_ORGANISATION_ID } from "../auth/principal.ts";
import type { Documents } from "../storage/documents.ts";
import { StorageError } from "../storage/errors.ts";
import type { TenderService } from "./service.ts";

const MAX_SHIPMENTS = 100_000_000;
const MAX_BASIS_POINTS = 10_000;
const MAX_RAW_ROWS = 100_000;
const BASIS_PREFIX = "basis-";
const BASIS_PATTERN = /^basis-[0-9a-f-]{36}-r(\d+)\.json$/i;

export const basisCountrySchema = z
  .object({
    countryCode: z.string().regex(/^[A-Z]{2}$/),
    rows: z
      .array(
        z
          .object({
            label: z.string().min(1).max(60),
            numberOfShipments: z.number().int().min(0).max(MAX_SHIPMENTS),
            economyShareBasisPoints: z
              .number()
              .int()
              .min(0)
              .max(MAX_BASIS_POINTS),
          })
          .strict(),
      )
      .max(40),
  })
  .strict();

// Keep the flattened source rows alongside the grouped workbook view. This
// lets an admin edit imported shipment data without losing row identity.
export const rawShipmentRowSchema = z
  .object({
    id: z.string().min(1).max(160),
    countryCode: z.string().regex(/^[A-Z]{2}$/),
    label: z.string().min(1).max(60),
    numberOfShipments: z.number().int().min(0).max(MAX_SHIPMENTS),
    economyShareBasisPoints: z.number().int().min(0).max(MAX_BASIS_POINTS),
  })
  .strict();

export const shipmentBasisSchema = z
  .object({
    tenderId: z.string().uuid(),
    revision: z.number().int().min(1),
    updatedAtUtc: z.string(),
    countries: z.array(basisCountrySchema).max(60),
    rawShipments: z.array(rawShipmentRowSchema).max(MAX_RAW_ROWS).default([]),
  })
  .strict();

export type BasisCountry = z.infer<typeof basisCountrySchema>;
export type RawShipmentRow = z.infer<typeof rawShipmentRowSchema>;
export type ShipmentBasis = z.infer<typeof shipmentBasisSchema>;

export class BasisAccessError extends Error {}

type Dependencies = { documents: Documents; tenders: TenderService };

export class ShipmentBasisService {
  private readonly deps: Dependencies;

  constructor(deps: Dependencies) {
    this.deps = deps;
  }

  async get(
    context: AccessContext,
    tenderId: string,
  ): Promise<ShipmentBasis | null> {
    await this.assertStaff(context, tenderId);
    return this.readLatest(context, tenderId);
  }

  // Invited carriers and staff may read the volumes to see what their prices add up to.
  // The tender check throws for a carrier that was not invited or a tender that does not
  // exist, so nothing is read in that case. Only then is the one basis file for this tender
  // read with a consultancy staff identity, because carriers have no storage access.
  async getForViewer(
    context: AccessContext,
    tenderId: string,
  ): Promise<ShipmentBasis | null> {
    await this.deps.tenders.get(context, tenderId);
    return this.readLatest(
      {
        userId: context.userId,
        organisationId: CONSULTANCY_ORGANISATION_ID,
        role: "consultant",
      },
      tenderId,
    );
  }

  private async readLatest(
    storageContext: AccessContext,
    tenderId: string,
  ): Promise<ShipmentBasis | null> {
    const files = await this.deps.documents.list(
      storageContext,
      { kind: "tender", tenderId },
      `${BASIS_PREFIX}${tenderId}-r`,
    );
    const latest = files
      .map((file) => ({ file, revision: revisionOf(file.name) }))
      .filter((item) => item.revision > 0)
      .sort((a, b) => b.revision - a.revision)[0];
    if (!latest) return null;
    return shipmentBasisSchema.parse(
      await this.deps.documents.readJson(storageContext, latest.file.id),
    );
  }

  async save(
    context: AccessContext,
    tenderId: string,
    countries: BasisCountry[],
    expectedRevision: number,
    rawShipments: RawShipmentRow[] = [],
  ): Promise<ShipmentBasis> {
    const current = await this.get(context, tenderId);
    if (context.role !== "master" && current) {
      assertEconomySharesUnchanged(current, countries, rawShipments);
    }
    if (context.role !== "master" && !current) {
      throw new BasisAccessError(
        "A master account must set the Economy percentage before other staff can edit shipments.",
      );
    }
    if ((current?.revision ?? 0) !== expectedRevision) {
      throw new StorageError("conflict", "Reload before saving again.");
    }
    const basis = shipmentBasisSchema.parse({
      tenderId,
      revision: expectedRevision + 1,
      updatedAtUtc: new Date().toISOString(),
      countries: countries.filter((country) =>
        country.rows.some((row) => row.numberOfShipments > 0),
      ),
      rawShipments,
    });
    await this.deps.documents.putJson(
      context,
      { kind: "tender", tenderId },
      `${BASIS_PREFIX}${tenderId}-r${basis.revision}.json`,
      basis,
    );
    return basis;
  }

  private async assertStaff(
    context: AccessContext,
    tenderId: string,
  ): Promise<void> {
    if (context.role === "carrier") {
      throw new BasisAccessError("Only staff can see the shipment basis.");
    }
    await this.deps.tenders.get(context, tenderId);
  }
}

const ECONOMY_LOCKED =
  "Only a master account can change the Economy percentage.";

// Other staff may edit and add shipments, but never introduce an Economy percentage: a row
// keeps its share, and a new row must use a share already in use for its country.
function assertEconomySharesUnchanged(
  current: ShipmentBasis,
  countries: BasisCountry[],
  rawShipments: RawShipmentRow[],
): void {
  const known = new Map<string, number>();
  const inUse = new Map<string, Set<number>>();
  const remember = (country: string, key: string, share: number) => {
    known.set(key, share);
    inUse.set(country, (inUse.get(country) ?? new Set()).add(share));
  };
  for (const row of current.rawShipments) {
    remember(row.countryCode, row.id, row.economyShareBasisPoints);
  }
  for (const country of current.countries) {
    for (const row of country.rows) {
      const key = `${country.countryCode}:${row.label}`;
      remember(country.countryCode, key, row.economyShareBasisPoints);
    }
  }
  const allowed = (
    country: string,
    previous: number | undefined,
    share: number,
  ) =>
    previous === undefined
      ? inUse.get(country)?.has(share) === true
      : previous === share;

  for (const row of rawShipments) {
    const previous =
      known.get(row.id) ?? known.get(`${row.countryCode}:${row.label}`);
    if (!allowed(row.countryCode, previous, row.economyShareBasisPoints)) {
      throw new BasisAccessError(ECONOMY_LOCKED);
    }
  }
  for (const country of countries) {
    for (const row of country.rows) {
      const previous = known.get(`${country.countryCode}:${row.label}`);
      if (
        !allowed(country.countryCode, previous, row.economyShareBasisPoints)
      ) {
        throw new BasisAccessError(ECONOMY_LOCKED);
      }
    }
  }
}

function revisionOf(name: string): number {
  return Number(BASIS_PATTERN.exec(name)?.[1] ?? 0);
}

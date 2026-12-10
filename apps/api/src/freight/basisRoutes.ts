// HTTP routes for the shipment basis used by bid and award comparison.
// Volume conversion and workbook parsing stay in tender domain services.

import { priceTemplateShipmentSchema } from "@freight-desk/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AccessContext } from "../auth/permissions.ts";
import type { Guard } from "../http/routeTypes.ts";
import { basisCountrySchema, rawShipmentRowSchema } from "../tenders/basis.ts";
import { parseBasisWorkbook } from "../tenders/basisWorkbook.ts";
import { BidStateError } from "../tenders/bidService.ts";
import type { PriceTemplateWorkbookInput } from "../tenders/priceTemplateExcel.ts";
import type { TenderRouteDependencies } from "./dependencies.ts";

const idParams = z.object({ id: z.string().uuid() });
const basisBody = z
  .object({
    countries: z.array(basisCountrySchema).max(60),
    rawShipments: z.array(rawShipmentRowSchema).max(100_000).optional(),
    revision: z.number().int().min(0),
  })
  .strict();
const compareBody = z
  .object({
    shipments: z.array(priceTemplateShipmentSchema).min(1).max(10_000),
  })
  .strict();

export function registerBasisRoutes(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  registerBasisReadRoutes(app, deps, guarded);
  registerBasisSaveRoutes(app, deps, guarded);
  registerBasisImportRoute(app, deps, guarded);
  registerBasisParseRoute(app, guarded);
  registerBasisCompareRoute(app, deps, guarded);
}

function registerBasisReadRoutes(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.get(
    "/api/tenders/:id/basis",
    guarded(async (context, request) => ({
      basis: await deps.basis.get(context, idParams.parse(request.params).id),
    })),
  );
  app.get(
    "/api/tenders/:id/bid-basis",
    guarded(async (context, request) => ({
      basis: await deps.basis.getForViewer(
        context,
        idParams.parse(request.params).id,
      ),
    })),
  );
}

function registerBasisSaveRoutes(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.put(
    "/api/tenders/:id/basis",
    guarded((context, request) => {
      const body = basisBody.parse(request.body);
      return deps.basis.save(
        context,
        idParams.parse(request.params).id,
        body.countries,
        body.revision,
        body.rawShipments,
      );
    }),
  );
}

function registerBasisImportRoute(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/tenders/:id/basis/import",
    guarded(async (context, request) => {
      if (!Buffer.isBuffer(request.body)) throw new z.ZodError([]);
      await deps.basis.get(context, idParams.parse(request.params).id);
      return {
        countries: await parseBasisWorkbook(
          request.body as unknown as PriceTemplateWorkbookInput,
        ),
      };
    }),
  );
}

// Reads a shipment basis workbook before any tender exists; nothing is saved here.
function registerBasisParseRoute(app: FastifyInstance, guarded: Guard): void {
  app.post(
    "/api/basis-template/parse",
    guarded(async (context, request) => {
      if (context.role === "carrier" || !Buffer.isBuffer(request.body)) {
        throw new z.ZodError([]);
      }
      return {
        countries: await parseBasisWorkbook(
          request.body as unknown as PriceTemplateWorkbookInput,
        ),
      };
    }),
  );
}

function registerBasisCompareRoute(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.get(
    "/api/tenders/:id/compare-basis",
    guarded(async (context, request) => {
      const id = idParams.parse(request.params).id;
      return deps.bids.compareVolumes(
        context,
        id,
        await volumesOf(deps, context, id),
      );
    }),
  );
}

export async function comparisonFor(
  deps: TenderRouteDependencies,
  context: AccessContext,
  tenderId: string,
  body: unknown,
) {
  const lines = z
    .object({ shipments: compareBody.shape.shipments.optional() })
    .passthrough()
    .parse(body ?? {});
  if (lines.shipments) {
    return deps.bids.compare(context, tenderId, lines.shipments);
  }
  return deps.bids.compareVolumes(
    context,
    tenderId,
    await volumesOf(deps, context, tenderId),
  );
}

async function volumesOf(
  deps: TenderRouteDependencies,
  context: AccessContext,
  tenderId: string,
) {
  const basis = await deps.basis.get(context, tenderId);
  if (!basis) throw new BidStateError("Add a shipment basis before comparing.");
  return basisVolumes(basis);
}

function basisVolumes(
  basis: Awaited<ReturnType<TenderRouteDependencies["basis"]["get"]>>,
) {
  if (basis?.rawShipments.length) {
    return basis.rawShipments.map((row) => ({
      countryCode: row.countryCode,
      bandLabel: row.label,
      numberOfShipments: row.numberOfShipments,
      economyShareBasisPoints: row.economyShareBasisPoints,
    }));
  }
  return (basis?.countries ?? []).flatMap((country) =>
    country.rows.map((row) => ({
      countryCode: country.countryCode,
      bandLabel: row.label,
      numberOfShipments: row.numberOfShipments,
      economyShareBasisPoints: row.economyShareBasisPoints,
    })),
  );
}

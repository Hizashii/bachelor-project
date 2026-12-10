// HTTP routes for carrier tariffs and shipment price comparison.
// Calculations and tariff rules stay in the tariff feature services.

import {
  type PriceShipment,
  tariffSchema,
  tenderCurrencySchema,
} from "@freight-desk/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AccessContext } from "../auth/permissions.ts";
import type { Guard } from "../http/routeTypes.ts";
import { removeWorkspace } from "../imports/tempFiles.ts";
import { TariffStateError } from "../tariffs/service.ts";
import type { TariffRouteDependencies } from "./dependencies.ts";
import { receiveUpload } from "./upload.ts";

const MAX_QUANTITY = 1_000_000;
const nameQuery = z.object({ name: z.string().min(1).max(200) });
const versionParams = z.object({
  organisationId: z.string().regex(/^[A-Za-z0-9-]{1,64}$/),
  tariffId: z.string().regex(/^[A-Za-z0-9-]{1,64}$/),
  version: z.coerce.number().int().positive(),
});
const shipmentSchema = z
  .object({
    originPostcode: z.string().nullable(),
    destinationPostcode: z.string().nullable(),
    originCountry: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .nullable()
      .optional(),
    destinationCountry: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .nullable()
      .optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    weightKg: z.number().nonnegative().max(MAX_QUANTITY).nullable(),
    pallets: z.number().nonnegative().max(MAX_QUANTITY).nullable(),
    loadingMeters: z.number().nonnegative().max(MAX_QUANTITY).nullable(),
    cubicMeters: z.number().nonnegative().max(MAX_QUANTITY).nullable(),
  })
  .strict();
const compareBody = z
  .object({
    carriers: z
      .array(z.object({ organisationId: z.string() }).strict())
      .max(50),
    shipment: shipmentSchema,
    currency: tenderCurrencySchema.default("DKK"),
  })
  .strict();

export function registerTariffRoutes(
  app: FastifyInstance,
  deps: TariffRouteDependencies,
  guarded: Guard,
): void {
  registerCarrierRoute(app, deps, guarded);
  registerVersionRoutes(app, deps, guarded);
  registerDraftRoutes(app, deps, guarded);
  registerTariffActions(app, deps, guarded);
  registerPriceComparisonRoute(app, deps, guarded);
}

function registerCarrierRoute(
  app: FastifyInstance,
  deps: TariffRouteDependencies,
  guarded: Guard,
): void {
  app.get(
    "/api/carriers",
    guarded(async (context) => {
      if (context.role === "carrier") return [];
      const carriers = await deps.listCarriers();
      const matches = await deps.tariffs.listCarrierTariffs(
        context,
        carriers.map((carrier) => carrier.organisationId),
      );
      const allowed = new Set(matches.map((item) => item.organisationId));
      return carriers.filter((carrier) => allowed.has(carrier.organisationId));
    }),
  );
}

function registerVersionRoutes(
  app: FastifyInstance,
  deps: TariffRouteDependencies,
  guarded: Guard,
): void {
  app.get(
    "/api/tariffs/:organisationId/:tariffId/versions",
    guarded((context, request) => {
      const { organisationId, tariffId } = versionParams
        .omit({ version: true })
        .parse(request.params);
      return deps.tariffs.listVersions(context, organisationId, tariffId);
    }),
  );
  app.get(
    "/api/tariffs/mine",
    guarded((context) => deps.tariffs.latestDraft(context)),
  );
}

function registerDraftRoutes(
  app: FastifyInstance,
  deps: TariffRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/tariffs/import",
    guarded(async (context, request) => {
      nameQuery.parse(request.query);
      deps.tariffs.assertCanEdit(context);
      const { workspace, path } = await receiveUpload(request.body as Buffer);
      try {
        return await deps.tariffs.readGrid(context, path);
      } finally {
        await removeWorkspace(workspace);
      }
    }),
  );
  app.put(
    "/api/tariffs",
    guarded((context, request) => {
      const body = z
        .object({ tariff: tariffSchema, ifMatch: z.string().optional() })
        .strict()
        .parse(request.body);
      return deps.tariffs.saveDraft(context, body.tariff, body.ifMatch);
    }),
  );
}

function registerTariffActions(
  app: FastifyInstance,
  deps: TariffRouteDependencies,
  guarded: Guard,
): void {
  registerTariffAction(app, deps, guarded, "submit");
  registerTariffAction(app, deps, guarded, "approve");
  registerTariffAction(app, deps, guarded, "activate");
}

function registerTariffAction(
  app: FastifyInstance,
  deps: TariffRouteDependencies,
  guarded: Guard,
  action: "submit" | "approve" | "activate",
): void {
  app.post(
    `/api/tariffs/:organisationId/:tariffId/:version/${action}`,
    guarded(async (context, request) => {
      const tariff = await loadTariff(context, request, deps);
      if (action === "submit") return deps.tariffs.submit(context, tariff);
      if (action === "approve") return deps.tariffs.approve(context, tariff);
      return deps.tariffs.activateVersion(context, tariff);
    }),
  );
}

async function loadTariff(
  context: AccessContext,
  request: FastifyRequest,
  deps: TariffRouteDependencies,
) {
  const { organisationId, tariffId, version } = versionParams.parse(
    request.params,
  );
  const found = await deps.tariffs.get(
    context,
    organisationId,
    tariffId,
    version,
  );
  if (!found) throw new TariffStateError("Tariff version not found.");
  return found.tariff;
}

function registerPriceComparisonRoute(
  app: FastifyInstance,
  deps: TariffRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/pricing/compare",
    guarded((context, request) => {
      const body = compareBody.parse(request.body);
      return deps.pricing.priceCarriers(
        context,
        body.carriers,
        body.shipment satisfies PriceShipment,
        body.currency,
      );
    }),
  );
}

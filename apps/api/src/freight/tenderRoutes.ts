// HTTP routes for tender setup and lifecycle actions.
// Bid, comparison and export routes live in bidRoutes.ts.

import {
  tenderDraftInputSchema,
  tenderStatusSchema,
} from "@freight-desk/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Guard } from "../http/routeTypes.ts";
import { registerLibraryRoutes } from "../library/routes.ts";
import { redactTender, registerAwardRoutes } from "./awardRoutes.ts";
import { registerBasisRoutes } from "./basisRoutes.ts";
import {
  registerBidRoutes,
  registerTenderComparisonRoutes,
} from "./bidRoutes.ts";
import type { TenderRouteDependencies } from "./dependencies.ts";
import { registerSeaRoutes } from "./seaRoutes.ts";

const idParams = z.object({ id: z.string().uuid() });
const tenderQuery = z
  .object({
    q: z.string().trim().max(200).optional(),
    status: tenderStatusSchema.optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    cursor: z.coerce.number().int().nonnegative().optional(),
  })
  .strict();
const tenderDraftBody = z.object({ draft: tenderDraftInputSchema }).strict();
const tenderUpdateBody = z
  .object({ draft: tenderDraftInputSchema, ifMatch: z.string().min(1) })
  .strict();
const tenderTransitionBody = z.object({ ifMatch: z.string().min(1) }).strict();
const tenderInvitationBody = z
  .object({
    carrierCompanyIds: z.array(z.string().uuid()).min(1).max(100),
    ifMatch: z.string().min(1),
  })
  .strict();
export function registerTenderRoutes(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  registerTenderListRoute(app, deps, guarded);
  registerTenderDetailRoute(app, deps, guarded);
  registerCarrierListRoute(app, deps, guarded);
  registerTenderCreateAndEditRoutes(app, deps, guarded);
  registerTenderOpenRoute(app, deps, guarded);
  registerTenderCloseRoute(app, deps, guarded);
  registerTenderStatusRoute(app, deps, guarded);
  registerInvitationRoute(app, deps, guarded);
  registerBidRoutes(app, deps, guarded);
  registerBasisRoutes(app, deps, guarded);
  registerSeaRoutes(app, deps, guarded);
  registerLibraryRoutes(app, deps, guarded);
  registerAwardRoutes(app, deps, guarded);
  registerTenderComparisonRoutes(app, deps, guarded);
}

function registerTenderListRoute(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.get(
    "/api/tenders",
    guarded(async (context, request) => {
      const query = tenderQuery.parse(request.query);
      const list = await deps.tenders.list(context, {
        query: query.q,
        status: query.status,
        limit: query.limit,
        cursor: query.cursor,
      });
      return {
        ...list,
        items: list.items.map((item) => redactTender(context, item)),
      };
    }),
  );
}

function registerTenderDetailRoute(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.get(
    "/api/tenders/:id",
    guarded(async (context, request) =>
      redactTender(
        context,
        await deps.tenders.get(context, idParams.parse(request.params).id),
      ),
    ),
  );
}

function registerCarrierListRoute(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.get(
    "/api/tender-carriers",
    guarded((context) =>
      context.role === "carrier" ? [] : deps.listCarriers(),
    ),
  );
}

function registerTenderCreateAndEditRoutes(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/tenders",
    guarded((context, request) =>
      deps.tenders.create(context, tenderDraftBody.parse(request.body).draft),
    ),
  );
  app.put(
    "/api/tenders/:id/draft",
    guarded((context, request) => {
      const body = tenderUpdateBody.parse(request.body);
      return deps.tenders.updateDraft(
        context,
        idParams.parse(request.params).id,
        body.draft,
        body.ifMatch,
      );
    }),
  );
}

function registerTenderOpenRoute(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/tenders/:id/open",
    guarded(async (context, request) => {
      const body = tenderTransitionBody.parse(request.body);
      const id = idParams.parse(request.params).id;
      const current = await deps.tenders.get(context, id);
      if (current.tender.transportMode === "sea") {
        await deps.seaBids.assertReadyToOpen(context, id);
      }
      return deps.tenders.open(context, id, body.ifMatch);
    }),
  );
}

function registerTenderCloseRoute(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/tenders/:id/close",
    guarded(async (context, request) => {
      const body = tenderTransitionBody.parse(request.body);
      const id = idParams.parse(request.params).id;
      const closed = await deps.tenders.close(context, id, body.ifMatch);
      if (closed.tender.transportMode === "sea") {
        await deps.seaBids.freezeRate(context, id);
      }
      return closed;
    }),
  );
}

const tenderStatusBody = z
  .object({
    status: z.enum(["draft", "open", "closed"]),
    ifMatch: z.string().min(1),
  })
  .strict();

function registerTenderStatusRoute(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/tenders/:id/status",
    guarded(async (context, request) => {
      const body = tenderStatusBody.parse(request.body);
      const id = idParams.parse(request.params).id;
      const current = await deps.tenders.get(context, id);
      const isSea = current.tender.transportMode === "sea";
      if (isSea && body.status === "open") {
        await deps.seaBids.assertReadyToOpen(context, id);
      }
      const saved = await deps.tenders.setStatus(
        context,
        id,
        body.ifMatch,
        body.status,
      );
      if (isSea && body.status === "closed") {
        await deps.seaBids.freezeRate(context, id);
      }
      return saved;
    }),
  );
}

function registerInvitationRoute(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/tenders/:id/invitations",
    guarded((context, request) => {
      const body = tenderInvitationBody.parse(request.body);
      return deps.tenders.invite(
        context,
        idParams.parse(request.params).id,
        body.carrierCompanyIds,
        body.ifMatch,
      );
    }),
  );
}

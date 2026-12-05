// HTTP routes for awarding tenders and showing outcome details.
// Award eligibility and bid access rules stay in tender services.

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AccessContext } from "../auth/permissions.ts";
import type { Guard } from "../http/routeTypes.ts";
import { BidStateError } from "../tenders/bidService.ts";
import { TenderAccessError, TenderStateError } from "../tenders/service.ts";
import type { AwardRouteDependencies } from "./dependencies.ts";

const idParams = z.object({ id: z.string().uuid() });
const awardBody = z
  .object({
    carrierCompanyId: z.string().uuid(),
    reason: z.string().trim().max(500).optional(),
    ifMatch: z.string().min(1),
  })
  .strict();

export function registerAwardRoutes(
  app: FastifyInstance,
  deps: AwardRouteDependencies,
  guarded: Guard,
): void {
  registerAwardRoute(app, deps, guarded);
  registerOutcomeRoute(app, deps, guarded);
  registerFeedbackRecipientsRoute(app, deps, guarded);
}

function registerAwardRoute(
  app: FastifyInstance,
  deps: AwardRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/tenders/:id/award",
    guarded(async (context, request) => {
      const id = idParams.parse(request.params).id;
      const body = awardBody.parse(request.body);
      const current = await deps.tenders.get(context, id);
      await assertCanAward(
        deps,
        context,
        id,
        current.tender.transportMode,
        body.carrierCompanyId,
      );
      return deps.tenders.award(context, id, body.ifMatch, {
        carrierCompanyId: body.carrierCompanyId,
        reason: body.reason || null,
      });
    }),
  );
}

async function assertCanAward(
  deps: AwardRouteDependencies,
  context: AccessContext,
  tenderId: string,
  transportMode: string | undefined,
  carrierCompanyId: string,
): Promise<void> {
  if (transportMode === "sea") {
    await deps.seaBids.assertCanAward(context, tenderId, carrierCompanyId);
    return;
  }
  const bids = await deps.bids.listSubmitted(context, tenderId);
  if (!bids.some((bid) => bid.carrierCompanyId === carrierCompanyId)) {
    throw new BidStateError("That carrier has not submitted a bid.");
  }
}

function registerOutcomeRoute(
  app: FastifyInstance,
  deps: AwardRouteDependencies,
  guarded: Guard,
): void {
  app.get(
    "/api/tenders/:id/outcome",
    guarded(async (context, request) => {
      const { tender } = await deps.tenders.get(
        context,
        idParams.parse(request.params).id,
      );
      return {
        status: tender.status,
        feedbackChannel: context.role === "carrier" ? "email" : "app",
      };
    }),
  );
}

function registerFeedbackRecipientsRoute(
  app: FastifyInstance,
  deps: AwardRouteDependencies,
  guarded: Guard,
): void {
  app.get(
    "/api/tenders/:id/feedback-recipients",
    guarded(async (context, request) => {
      const { tender } = await feedbackTender(deps, context, request.params);
      const invited = new Set(tender.invitedCarrierCompanyIds);
      return (await deps.listCarrierContacts()).filter((contact) =>
        invited.has(contact.organisationId),
      );
    }),
  );
}

async function feedbackTender(
  deps: AwardRouteDependencies,
  context: AccessContext,
  params: unknown,
) {
  if (context.role !== "master") {
    throw new TenderAccessError(
      "Only a master account can prepare carrier feedback emails.",
    );
  }
  const { tender } = await deps.tenders.get(context, idParams.parse(params).id);
  if (tender.status !== "closed" && tender.status !== "awarded") {
    throw new TenderStateError(
      "Feedback emails are available after the tender round closes.",
    );
  }
  return { tender };
}

export function redactTender<T extends { tender: Record<string, unknown> }>(
  context: AccessContext,
  saved: T,
): T {
  if (context.role !== "carrier") return saved;
  return {
    ...saved,
    tender: {
      ...saved.tender,
      awardedCarrierCompanyId: null,
      awardReason: null,
    },
  };
}

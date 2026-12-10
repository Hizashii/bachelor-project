// HTTP routes for bid submission, comparison and tender exports.
// Bid validation and pricing stay in the tender feature services.

import { priceTemplateShipmentSchema } from "@freight-desk/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import type { Guard } from "../http/routeTypes.ts";
import { buildComparisonPdf, buildResultWorkbook } from "../tenders/exports.ts";
import { buildFullWorkbook } from "../tenders/fullExport.ts";
import type { PriceTemplateWorkbookInput } from "../tenders/priceTemplateExcel.ts";
import { readTemplateFile } from "../tenders/templateFiles.ts";
import { comparisonFor } from "./basisRoutes.ts";
import type { TenderRouteDependencies } from "./dependencies.ts";

const idParams = z.object({ id: z.string().uuid() });
const compareBody = z
  .object({
    shipments: z.array(priceTemplateShipmentSchema).min(1).max(10_000),
  })
  .strict();

export function registerBidRoutes(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  registerBidSubmitRoute(app, deps, guarded);
  registerStaffBidRoute(app, deps, guarded);
  registerSubmittedBidsRoute(app, deps, guarded);
}

export function registerTenderComparisonRoutes(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  registerBidStatusRoute(app, deps, guarded);
  registerCompareRoute(app, deps, guarded);
  registerBidTemplateRoute(app, deps, guarded);
  registerExportRoutes(app, deps, guarded);
}

function registerBidSubmitRoute(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/tenders/:id/bids",
    guarded((context, request) => {
      if (!Buffer.isBuffer(request.body)) throw new z.ZodError([]);
      return deps.bids.submit(
        context,
        idParams.parse(request.params).id,
        request.body as unknown as PriceTemplateWorkbookInput,
      );
    }),
  );
}

function registerStaffBidRoute(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/tenders/:id/bids/:carrierId",
    guarded((context, request) => {
      if (!Buffer.isBuffer(request.body)) throw new z.ZodError([]);
      const params = idParams
        .extend({ carrierId: z.string().min(1) })
        .parse(request.params);
      return deps.bids.submitForCarrier(
        context,
        params.id,
        params.carrierId,
        request.body as unknown as PriceTemplateWorkbookInput,
      );
    }),
  );
}

function registerSubmittedBidsRoute(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.get(
    "/api/tenders/:id/bids",
    guarded((context, request) =>
      deps.bids.listSubmitted(context, idParams.parse(request.params).id),
    ),
  );
}

function registerBidStatusRoute(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.get(
    "/api/tenders/:id/bid-status",
    guarded((context, request) =>
      deps.bids.status(context, idParams.parse(request.params).id),
    ),
  );
}

function registerCompareRoute(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/tenders/:id/compare",
    guarded((context, request) => {
      const body = compareBody.parse(request.body);
      return deps.bids.compare(
        context,
        idParams.parse(request.params).id,
        body.shipments,
      );
    }),
  );
}

function registerBidTemplateRoute(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.get(
    "/api/tenders/:id/bid-template",
    guarded(async (context, request, reply) => {
      const id = idParams.parse(request.params).id;
      await deps.tenders.get(context, id);
      const workbook = await readTemplateFile("express-price");
      return sendDownload(
        reply,
        workbook,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        `tender-${id}-price-template.xlsx`,
      );
    }),
  );
}

function registerExportRoutes(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  registerFullExportRoute(app, deps, guarded);
  registerWorkbookExportRoute(app, deps, guarded);
  registerPdfExportRoute(app, deps, guarded);
}

function registerFullExportRoute(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.get(
    "/api/tenders/:id/export-all.xlsx",
    guarded(async (context, request, reply) => {
      const id = idParams.parse(request.params).id;
      const bids = await deps.bids.listSubmitted(context, id);
      const basis = await deps.basis.get(context, id);
      return sendDownload(
        reply,
        await buildFullWorkbook(bids, basis),
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        `tender-${id}-all-rows.xlsx`,
      );
    }),
  );
}

function registerWorkbookExportRoute(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/tenders/:id/export.xlsx",
    guarded(async (context, request, reply) => {
      const id = idParams.parse(request.params).id;
      const comparison = await comparisonFor(deps, context, id, request.body);
      const workbook = await buildResultWorkbook(comparison);
      return sendDownload(
        reply,
        workbook,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        `tender-${id}-comparison.xlsx`,
      );
    }),
  );
}

function registerPdfExportRoute(
  app: FastifyInstance,
  deps: TenderRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/tenders/:id/export.pdf",
    guarded(async (context, request, reply) => {
      const id = idParams.parse(request.params).id;
      const comparison = await comparisonFor(deps, context, id, request.body);
      const pdf = await buildComparisonPdf(comparison);
      return sendDownload(
        reply,
        pdf,
        "application/pdf",
        `tender-${id}-comparison.pdf`,
      );
    }),
  );
}

function sendDownload(
  reply: FastifyReply,
  body: unknown,
  contentType: string,
  fileName: string,
): FastifyReply {
  return reply
    .type(contentType)
    .header("Content-Disposition", `attachment; filename="${fileName}"`)
    .send(body);
}

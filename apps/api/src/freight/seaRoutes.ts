// Sea import routes: the exchange rate of a tender, lanes, carrier prices and the comparison.

import { exchangeRateInputSchema } from "@freight-desk/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Guard } from "../http/routeTypes.ts";
import { buildSeaPdf } from "../tenders/seaPdf.ts";
import {
  parseSeaTemplate,
  type SeaTemplateInput,
} from "../tenders/seaTemplateImport.ts";
import { buildSeaWorkbook } from "../tenders/seaWorkbook.ts";
import type { SeaRouteDependencies } from "./dependencies.ts";

const idParams = z.object({ id: z.string().uuid() });
const lanesBody = z
  .object({
    lanes: z.array(z.unknown()),
    expectedRevision: z.number().int().min(0),
  })
  .strict();

export function registerSeaRoutes(
  app: FastifyInstance,
  deps: SeaRouteDependencies,
  guarded: Guard,
): void {
  app.get(
    "/api/tenders/:id/exchange-rate",
    guarded(async (context, request) => {
      const id = idParams.parse(request.params).id;
      await deps.tenders.get(context, id);
      return deps.exchangeRates.get(context, id);
    }),
  );
  app.put(
    "/api/tenders/:id/exchange-rate",
    guarded(async (context, request) => {
      const id = idParams.parse(request.params).id;
      await deps.tenders.get(context, id);
      return deps.exchangeRates.set(
        context,
        id,
        exchangeRateInputSchema.parse(request.body),
      );
    }),
  );
  // Reads a filled-in Import Sea template and returns its rows; nothing is saved here.
  app.post(
    "/api/sea-template/parse",
    guarded((_context, request) =>
      parseSeaTemplate(request.body as SeaTemplateInput),
    ),
  );
  app.get(
    "/api/tenders/:id/sea-lanes",
    guarded((context, request) =>
      deps.seaLanes.get(context, idParams.parse(request.params).id),
    ),
  );
  app.put(
    "/api/tenders/:id/sea-lanes",
    guarded((context, request) => {
      const body = lanesBody.parse(request.body);
      return deps.seaLanes.save(
        context,
        idParams.parse(request.params).id,
        body.lanes,
        body.expectedRevision,
      );
    }),
  );
  app.put(
    "/api/tenders/:id/sea-bid",
    guarded((context, request) =>
      deps.seaBids.submit(
        context,
        idParams.parse(request.params).id,
        request.body,
      ),
    ),
  );
  app.get(
    "/api/tenders/:id/sea-bid",
    guarded((context, request) =>
      deps.seaBids.mine(context, idParams.parse(request.params).id),
    ),
  );
  app.get(
    "/api/tenders/:id/sea-comparison",
    guarded((context, request) =>
      deps.seaBids.compare(context, idParams.parse(request.params).id),
    ),
  );
  app.get(
    "/api/tenders/:id/sea-comparison.pdf",
    guarded(async (context, request, reply) => {
      const id = idParams.parse(request.params).id;
      const { tender } = await deps.tenders.get(context, id);
      const body = await buildSeaPdf(
        tender.name,
        await deps.seaBids.compare(context, id),
      );
      return reply
        .type("application/pdf")
        .header(
          "Content-Disposition",
          `attachment; filename="sea-import-${id}.pdf"`,
        )
        .send(body);
    }),
  );
  app.get(
    "/api/tenders/:id/sea-workbook",
    guarded(async (context, request, reply) => {
      const id = idParams.parse(request.params).id;
      const { tender } = await deps.tenders.get(context, id);
      const body = await buildSeaWorkbook({
        tenderName: tender.name,
        comparison: await deps.seaBids.compare(context, id),
      });
      return reply
        .type(
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        .header(
          "Content-Disposition",
          `attachment; filename="sea-import-${id}.xlsx"`,
        )
        .send(body);
    }),
  );
}

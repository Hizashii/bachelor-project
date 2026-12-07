// Composes freight routes and maps service errors to HTTP responses.
// Feature route registration and business rules live in their own modules.

import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AccessContext } from "../auth/permissions.ts";
import { accessContextOf } from "../auth/principal.ts";
import {
  ImportAccessError,
  ImportStateError,
} from "../imports/importService.ts";
import { DraftNotFoundError } from "../imports/library.ts";
import { MappingError } from "../imports/processShipments.ts";
import { UnreadableFileError } from "../imports/readRows.ts";
import { sweepExpired } from "../imports/tempFiles.ts";
import { LibraryAccessError, LibraryInvalidError } from "../library/service.ts";
import { StorageError } from "../storage/errors.ts";
import { TariffAccessError, TariffStateError } from "../tariffs/service.ts";
import { BasisAccessError } from "../tenders/basis.ts";
import { BidAccessError, BidStateError } from "../tenders/bidService.ts";
import { ExchangeRateAccessError } from "../tenders/exchangeRate.ts";
import { PriceTemplateWorkbookError } from "../tenders/priceTemplateExcel.ts";
import { SeaBidError } from "../tenders/seaBids.ts";
import { SeaLanesError } from "../tenders/seaLanes.ts";
import { SeaTemplateError } from "../tenders/seaTemplateImport.ts";
import {
  TenderAccessError,
  TenderNotFoundError,
  TenderStateError,
} from "../tenders/service.ts";
import type { FreightDependencies } from "./dependencies.ts";
import { registerImportRoutes } from "./importRoutes.ts";
import { registerTariffRoutes } from "./tariffRoutes.ts";
import { registerTenderRoutes } from "./tenderRoutes.ts";
import { UploadTooLargeError } from "./upload.ts";

const SWEEP_EVERY_MS = 5 * 60_000;

const FRIENDLY: [new (...args: never[]) => Error, number, string][] = [
  [ImportAccessError, 404, "We could not find that file."],
  [DraftNotFoundError, 404, "We could not find that draft."],
  [TariffAccessError, 403, "You do not have access to that."],
  [ImportStateError, 409, "The file is not ready for that yet."],
  [TariffStateError, 409, "That change is not allowed for this tariff."],
  [TenderAccessError, 403, "You do not have access to that tender."],
  [TenderNotFoundError, 404, "We could not find that tender."],
  [
    TenderStateError,
    409,
    "That tender cannot be changed in its current state.",
  ],
  [BidAccessError, 403, "You do not have access to that bid."],
  [BasisAccessError, 403, "Only staff can use the shipment basis."],
  [ExchangeRateAccessError, 403, "Only an admin can change the exchange rate."],
  [LibraryAccessError, 403, "Only an admin can organise the library."],
  [BidStateError, 409, "That bid cannot be changed right now."],
  [
    PriceTemplateWorkbookError,
    422,
    "We could not read the carrier price template.",
  ],
  [UnreadableFileError, 422, "We could not read that file. Use .xlsx or .csv."],
  [MappingError, 422, "Some required columns are not matched yet."],
  [UploadTooLargeError, 413, "That file is too large."],
  [z.ZodError, 400, "Some of the information is not valid."],
];

const STORAGE_MESSAGES: Record<number, string> = {
  403: "You do not have access to that.",
  404: "We could not find that file.",
  409: "Someone else changed this. Reload and try again.",
  429: "Storage is busy. Please try again in a moment.",
};

function fail(reply: FastifyReply, error: unknown) {
  if (error instanceof StorageError) {
    const message =
      STORAGE_MESSAGES[error.statusCode] ??
      "Storage is not available right now.";
    return reply.code(error.statusCode).send({ message });
  }
  if (
    error instanceof SeaLanesError ||
    error instanceof SeaBidError ||
    error instanceof SeaTemplateError ||
    error instanceof LibraryInvalidError
  ) {
    return reply.code(422).send({ message: error.message });
  }
  const match = FRIENDLY.find(([type]) => error instanceof type);
  const [, status, message] = match ?? [
    Error,
    500,
    "Something went wrong. Please try again.",
  ];
  const detail =
    error instanceof PriceTemplateWorkbookError ? ` ${error.message}` : "";
  return reply.code(status).send({ message: message + detail });
}

export function registerFreightRoutes(
  app: FastifyInstance,
  deps: FreightDependencies,
): void {
  const sweep = setInterval(() => {
    void sweepExpired().catch(() => undefined);
  }, SWEEP_EVERY_MS);
  sweep.unref();
  app.addHook("onClose", async () => clearInterval(sweep));

  const guarded =
    <T>(
      handler: (
        context: AccessContext,
        request: FastifyRequest,
        reply: FastifyReply,
      ) => Promise<T> | T,
    ) =>
    async (request: FastifyRequest, reply: FastifyReply) => {
      const context = request.auth ? accessContextOf(request.auth.user) : null;
      if (!context) return reply.code(401).send({ message: "Please sign in." });
      try {
        return await handler(context, request, reply);
      } catch (error) {
        return fail(reply, error);
      }
    };

  registerImportRoutes(app, deps, guarded);
  registerTenderRoutes(app, deps, guarded);
  registerTariffRoutes(app, deps, guarded);
}

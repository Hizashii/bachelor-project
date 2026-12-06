// HTTP routes for running, checking and saving shipment import jobs.
// It does not inspect spreadsheets or write to storage directly.

import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Guard } from "../http/routeTypes.ts";
import type { ImportRouteDependencies } from "./dependencies.ts";
import { importIdParams, importProcessBody } from "./importSchemas.ts";

export function registerImportJobRoutes(
  app: FastifyInstance,
  deps: ImportRouteDependencies,
  guarded: Guard,
): void {
  registerProcessRoute(app, deps, guarded);
  registerJobRoute(app, deps, guarded);
  registerCancelRoute(app, deps, guarded);
  registerRetryRoute(app, deps, guarded);
  registerSaveRoute(app, deps, guarded);
  registerTokenRoute(app, deps, guarded);
  registerDiscardRoute(app, deps, guarded);
}

function registerProcessRoute(
  app: FastifyInstance,
  deps: ImportRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/imports/:id/process",
    guarded((context, request) => {
      const body = importProcessBody.parse(request.body);
      return deps.imports.start(
        context,
        importIdOf(request),
        body.mapping,
        body.format,
      );
    }),
  );
}

function registerJobRoute(
  app: FastifyInstance,
  deps: ImportRouteDependencies,
  guarded: Guard,
): void {
  app.get(
    "/api/imports/:id/job",
    guarded((context, request) =>
      deps.imports.job(context, importIdOf(request)),
    ),
  );
}

function registerCancelRoute(
  app: FastifyInstance,
  deps: ImportRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/imports/:id/cancel",
    guarded((context, request) =>
      deps.imports.cancel(context, importIdOf(request)),
    ),
  );
}

function registerRetryRoute(
  app: FastifyInstance,
  deps: ImportRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/imports/:id/retry",
    guarded((context, request) =>
      deps.imports.retry(context, importIdOf(request)),
    ),
  );
}

function registerSaveRoute(
  app: FastifyInstance,
  deps: ImportRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/imports/:id/save",
    guarded((context, request) =>
      deps.imports.saveToCloud(context, importIdOf(request)),
    ),
  );
}

function registerTokenRoute(
  app: FastifyInstance,
  deps: ImportRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/imports/:id/download",
    guarded((context, request) => ({
      token: deps.imports.download(context, importIdOf(request)),
    })),
  );
}

function registerDiscardRoute(
  app: FastifyInstance,
  deps: ImportRouteDependencies,
  guarded: Guard,
): void {
  app.delete(
    "/api/imports/:id",
    guarded(async (context, request) => {
      await deps.imports.discard(context, importIdOf(request));
      return { ok: true };
    }),
  );
}

function importIdOf(request: FastifyRequest): string {
  return importIdParams.parse(request.params).id;
}

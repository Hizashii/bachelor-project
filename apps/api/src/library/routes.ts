// The document library routes: read the folder tree, and let an admin save a new one.

import type { FastifyInstance } from "fastify";
import type { FreightDependencies, Guard } from "../freight/routes.ts";

export function registerLibraryRoutes(
  app: FastifyInstance,
  deps: FreightDependencies,
  guarded: Guard,
): void {
  app.get(
    "/api/library",
    guarded((context) => deps.documentLibrary.get(context)),
  );
  app.put(
    "/api/library",
    guarded((context, request) =>
      deps.documentLibrary.save(context, request.body),
    ),
  );
}

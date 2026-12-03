// The document library routes: read the folder tree, and let an admin save a new one.

import type { FastifyInstance } from "fastify";
import type { Guard } from "../http/routeTypes.ts";
import type { LibraryService } from "./service.ts";

type LibraryRouteDependencies = {
  documentLibrary: LibraryService;
};

export function registerLibraryRoutes(
  app: FastifyInstance,
  deps: LibraryRouteDependencies,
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

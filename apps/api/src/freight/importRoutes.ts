// HTTP routes for shipment file imports and import drafts.
// Processing and file storage stay in their feature services.

import { createReadStream } from "node:fs";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Guard } from "../http/routeTypes.ts";
import { resolveDownload } from "../imports/tempFiles.ts";
import type { ImportRouteDependencies } from "./dependencies.ts";
import { registerImportJobRoutes } from "./importJobRoutes.ts";
import {
  importIdParams,
  importNameQuery,
  importPreviewBody,
  importProcessBody,
  rememberMappingBody,
} from "./importSchemas.ts";
import { receiveUpload } from "./upload.ts";

export function registerImportRoutes(
  app: FastifyInstance,
  deps: ImportRouteDependencies,
  guarded: Guard,
): void {
  registerUploadRoute(app, deps, guarded);
  registerPreviewRoute(app, deps, guarded);
  registerRememberMappingRoute(app, deps, guarded);
  registerSaveImportDraftRoute(app, deps, guarded);
  registerDraftRoutes(app, deps, guarded);
  registerImportJobRoutes(app, deps, guarded);
  registerDownloadRoute(app, guarded);
}

function registerUploadRoute(
  app: FastifyInstance,
  deps: ImportRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/imports",
    guarded(async (context, request) => {
      const { name } = importNameQuery.parse(request.query);
      const { workspace, path } = await receiveUpload(request.body as Buffer);
      return deps.library.openUpload(context, workspace, name, path);
    }),
  );
}

function registerPreviewRoute(
  app: FastifyInstance,
  deps: ImportRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/imports/:id/preview",
    guarded((context, request) =>
      deps.imports.previewCleaning(
        context,
        importIdOf(request),
        importPreviewBody.parse(request.body).mapping,
      ),
    ),
  );
}

function registerRememberMappingRoute(
  app: FastifyInstance,
  deps: ImportRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/imports/:id/remember-mapping",
    guarded((context, request) => {
      const body = rememberMappingBody.parse(request.body);
      return deps.library.rememberMapping(
        context,
        importIdOf(request),
        body.name,
        body.mapping,
      );
    }),
  );
}

function registerSaveImportDraftRoute(
  app: FastifyInstance,
  deps: ImportRouteDependencies,
  guarded: Guard,
): void {
  app.post(
    "/api/imports/:id/draft",
    guarded((context, request) => {
      const body = importProcessBody.parse(request.body);
      return deps.library.saveDraft(
        context,
        importIdOf(request),
        body.mapping,
        body.format,
      );
    }),
  );
}

function registerDraftRoutes(
  app: FastifyInstance,
  deps: ImportRouteDependencies,
  guarded: Guard,
): void {
  app.get(
    "/api/drafts",
    guarded((context) => deps.library.listDrafts(context)),
  );
  app.post(
    "/api/drafts/:id/reopen",
    guarded((context, request) =>
      deps.library.reopenDraft(context, importIdOf(request)),
    ),
  );
  app.delete(
    "/api/drafts/:id",
    guarded(async (context, request) => {
      await deps.library.discardDraft(context, importIdOf(request));
      return { ok: true };
    }),
  );
}

function importIdOf(request: FastifyRequest): string {
  return importIdParams.parse(request.params).id;
}

function registerDownloadRoute(app: FastifyInstance, guarded: Guard): void {
  app.get(
    "/api/downloads/:token",
    guarded((context, request, reply) => {
      const { token } = z
        .object({ token: z.string().regex(/^[a-f0-9]{64}$/) })
        .parse(request.params);
      const file = resolveDownload(context, token);
      if (!file) {
        return reply
          .code(404)
          .send({ message: "This download link has expired." });
      }
      reply.header(
        "content-disposition",
        `attachment; filename="${file.fileName}"`,
      );
      reply.header("cache-control", "no-store");
      return reply.send(createReadStream(file.path));
    }),
  );
}

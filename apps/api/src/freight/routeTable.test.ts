// Pins the freight route table and its sign-in guard without a database. The routes were
// split into several modules, so this catches a dropped, renamed or duplicated route and
// a handler that forgot the guard. Behavior with real services is covered in routes.test.ts.

import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import type { FreightDependencies } from "./dependencies.ts";
import { registerFreightRoutes } from "./routes.ts";

const EXPECTED_ROUTES = [
  "DELETE /api/drafts/:id",
  "DELETE /api/imports/:id",
  "GET /api/carriers",
  "GET /api/downloads/:token",
  "GET /api/drafts",
  "GET /api/imports/:id/job",
  "GET /api/tariffs/:organisationId/:tariffId/versions",
  "GET /api/tariffs/mine",
  "GET /api/tender-carriers",
  "GET /api/tenders",
  "GET /api/tenders/:id",
  "GET /api/tenders/:id/basis",
  "GET /api/tenders/:id/bid-basis",
  "GET /api/tenders/:id/bids",
  "GET /api/tenders/:id/bid-status",
  "GET /api/tenders/:id/bid-template",
  "GET /api/tenders/:id/compare-basis",
  "GET /api/tenders/:id/exchange-rate",
  "GET /api/tenders/:id/export-all.xlsx",
  "GET /api/tenders/:id/feedback-recipients",
  "GET /api/tenders/:id/outcome",
  "GET /api/tenders/:id/sea-bid",
  "GET /api/tenders/:id/sea-comparison",
  "GET /api/tenders/:id/sea-lanes",
  "GET /api/tenders/:id/sea-workbook",
  "POST /api/drafts/:id/reopen",
  "POST /api/imports",
  "POST /api/imports/:id/cancel",
  "POST /api/imports/:id/download",
  "POST /api/imports/:id/draft",
  "POST /api/basis-template/parse",
  "POST /api/imports/:id/preview",
  "POST /api/imports/:id/process",
  "POST /api/imports/:id/remember-mapping",
  "POST /api/imports/:id/retry",
  "POST /api/imports/:id/save",
  "POST /api/pricing/compare",
  "POST /api/sea-template/parse",
  "POST /api/tariffs/:organisationId/:tariffId/:version/activate",
  "POST /api/tariffs/:organisationId/:tariffId/:version/approve",
  "POST /api/tariffs/:organisationId/:tariffId/:version/submit",
  "POST /api/tariffs/import",
  "POST /api/tenders",
  "POST /api/tenders/:id/award",
  "POST /api/tenders/:id/basis/import",
  "POST /api/tenders/:id/bids",
  "POST /api/tenders/:id/bids/:carrierId",
  "POST /api/tenders/:id/close",
  "POST /api/tenders/:id/compare",
  "POST /api/tenders/:id/export.pdf",
  "POST /api/tenders/:id/export.xlsx",
  "POST /api/tenders/:id/invitations",
  "POST /api/tenders/:id/open",
  "POST /api/tenders/:id/status",
  "PUT /api/tariffs",
  "PUT /api/tenders/:id/basis",
  "PUT /api/tenders/:id/draft",
  "PUT /api/tenders/:id/exchange-rate",
  "PUT /api/tenders/:id/sea-bid",
  "PUT /api/tenders/:id/sea-lanes",
];

// Collects "METHOD path" for every route registered by the freight modules.
async function registeredRoutes() {
  const app = Fastify();
  const seen: string[] = [];
  app.addHook("onRoute", (route) => {
    for (const method of [route.method].flat()) {
      if (method !== "HEAD") seen.push(`${method} ${route.url}`);
    }
  });
  registerFreightRoutes(app, {} as FreightDependencies);
  await app.ready();
  return { app, routes: seen };
}

describe("freight route table", () => {
  it("registers no route twice", async () => {
    const { app, routes } = await registeredRoutes();
    await app.close();
    expect(routes.filter((r, i) => routes.indexOf(r) !== i)).toEqual([]);
  });

  it("still serves the routes the app and the old single-file module exposed", async () => {
    const { app, routes } = await registeredRoutes();
    await app.close();
    const missing = EXPECTED_ROUTES.filter((r) => !routes.includes(r));
    expect(missing).toEqual([]);
  });

  it("serves the three tariff actions", async () => {
    const { app, routes } = await registeredRoutes();
    await app.close();
    for (const action of ["submit", "approve", "activate"]) {
      expect(routes).toContain(
        `POST /api/tariffs/:organisationId/:tariffId/:version/${action}`,
      );
    }
  });

  it("answers 401 before doing any work when nobody is signed in", async () => {
    const { app, routes } = await registeredRoutes();
    const unguarded: string[] = [];
    for (const route of routes) {
      const [method, path] = route.split(" ") as [string, string];
      const url = path.replace(/:[A-Za-z]+/g, "x");
      const response = await app.inject({ method: method as "GET", url });
      if (response.statusCode !== 401) {
        unguarded.push(`${route} -> ${response.statusCode}`);
      }
    }
    await app.close();
    expect(unguarded).toEqual([]);
  });
});

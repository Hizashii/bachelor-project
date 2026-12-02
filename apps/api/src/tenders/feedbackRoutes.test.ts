// HTTP tests for the round and feedback rules: no live bid status for carriers, and carrier
// feedback contacts only for a master, only after the round closes, only for invited carriers.
// Needs TEST_DATABASE_URL (skipped without it).

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestApp } from "../testing/testApp.ts";
import { testDatabaseUrl } from "../testing/testDatabase.ts";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;

const draft = {
  name: "Spring round",
  customerReference: "CUST-9",
  displayTimeZone: "Europe/Copenhagen",
  currency: "DKK",
};

describe.skipIf(!testDatabaseUrl)("tender rounds and feedback", () => {
  let t: TestApp;
  let blue: string;

  beforeAll(async () => {
    t = await createTestApp();
    blue = (await t.accounts.createCarrier("Blue Fjord ApS", "Blue Fjord")).id;
    const north = (await t.accounts.createCarrier("Northstar A/S", "Northstar"))
      .id;
    await t.addUser({ email: "master@fb.test", role: "master" });
    await t.addUser({ email: "staff@fb.test", role: "consultant" });
    await t.addUser({ email: "a@blue.fb", role: "carrier", carrierId: blue });
    await t.addUser({ email: "b@north.fb", role: "carrier", carrierId: north });
  });
  afterAll(() => t.database.end());

  const call = async (
    who: string,
    method: "GET" | "POST",
    url: string,
    payload?: unknown,
  ) => {
    const { headers } = await t.login(who);
    return t.app.inject({ method, url, headers, payload: payload as never });
  };

  async function inviteBlueAndOpen() {
    const created = (
      await call("master@fb.test", "POST", "/api/tenders", { draft })
    ).json();
    const id = created.tender.id as string;
    const invited = (
      await call("master@fb.test", "POST", `/api/tenders/${id}/invitations`, {
        carrierCompanyIds: [blue],
        ifMatch: created.etag,
      })
    ).json();
    const opened = (
      await call("master@fb.test", "POST", `/api/tenders/${id}/open`, {
        ifMatch: invited.etag,
      })
    ).json();
    return { id, etag: opened.etag as string };
  }

  it("gives carrier contacts only after the round closes, and only for invited carriers", async () => {
    const { id, etag } = await inviteBlueAndOpen();
    const url = `/api/tenders/${id}/feedback-recipients`;

    expect((await call("master@fb.test", "GET", url)).statusCode).toBe(409);

    await call("master@fb.test", "POST", `/api/tenders/${id}/close`, {
      ifMatch: etag,
    });
    const response = await call("master@fb.test", "GET", url);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([
      { organisationId: blue, name: "Blue Fjord", email: "a@blue.fb" },
    ]);
  });

  it("keeps the feedback contacts away from consultants and carriers", async () => {
    const { id, etag } = await inviteBlueAndOpen();
    await call("master@fb.test", "POST", `/api/tenders/${id}/close`, {
      ifMatch: etag,
    });
    const url = `/api/tenders/${id}/feedback-recipients`;
    expect((await call("staff@fb.test", "GET", url)).statusCode).toBe(403);
    expect((await call("a@blue.fb", "GET", url)).statusCode).toBe(403);
  });

  it("tells carriers to expect feedback by email and staff to use the app", async () => {
    const { id } = await inviteBlueAndOpen();
    const url = `/api/tenders/${id}/outcome`;
    expect((await call("a@blue.fb", "GET", url)).json().feedbackChannel).toBe(
      "email",
    );
    expect(
      (await call("staff@fb.test", "GET", url)).json().feedbackChannel,
    ).toBe("app");
  });
});

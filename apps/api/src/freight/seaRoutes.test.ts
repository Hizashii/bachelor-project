import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestApp } from "../testing/testApp.ts";
import { testDatabaseUrl } from "../testing/testDatabase.ts";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;

describe.skipIf(!testDatabaseUrl)("sea import routes", () => {
  let t: TestApp;
  let carrierId = "";

  beforeAll(async () => {
    t = await createTestApp();
    await t.addUser({ email: "admin-sea@example.test", role: "master" });
    await t.addUser({ email: "staff-sea@example.test", role: "consultant" });
    carrierId = (await t.accounts.createCarrier("Sea Carrier", "Sea Carrier"))
      .id;
    await t.addUser({
      email: "carrier-sea@example.test",
      role: "carrier",
      carrierId,
    });
  });

  afterAll(() => t.database.end());

  const lane = {
    countryCode: "CN",
    city: "Shanghai",
    quantities: { dc20: 2, dc40: 0, hc40: 0, lclCbm: 0 },
  };
  const charges = {
    terminalPerCbm: 0,
    tadPer20ft: 0,
    terminalPerContainer: 0,
    blFee: 0,
    customs: 0,
    deliveryPerCbm: 0,
    deliveryPerContainer: 0,
  };

  async function draftSeaTender(withLanes: boolean) {
    const headers = (await t.login("admin-sea@example.test")).headers;
    const created = (
      await t.app.inject({
        method: "POST",
        url: "/api/tenders",
        headers,
        payload: {
          draft: {
            name: "Sea bids",
            customerReference: "SEA-2",
            displayTimeZone: "Europe/Copenhagen",
            currency: "DKK",
            transportMode: "sea",
          },
        },
      })
    ).json();
    const tenderId = created.tender.id as string;
    let laneId = "";
    if (withLanes) {
      const saved = await t.app.inject({
        method: "PUT",
        url: `/api/tenders/${tenderId}/sea-lanes`,
        headers,
        payload: { lanes: [lane], expectedRevision: 0 },
      });
      laneId = saved.json().lanes[0].id;
    }
    const invited = (
      await t.app.inject({
        method: "POST",
        url: `/api/tenders/${tenderId}/invitations`,
        headers,
        payload: { carrierCompanyIds: [carrierId], ifMatch: created.etag },
      })
    ).json();
    return { headers, tenderId, laneId, etag: invited.etag as string };
  }

  it("needs a sign-in for the exchange rate", async () => {
    const { tenderId } = await draftSeaTender(false);
    expect(
      (
        await t.app.inject({
          method: "GET",
          url: `/api/tenders/${tenderId}/exchange-rate`,
        })
      ).statusCode,
    ).toBe(401);
  });

  it("returns null until the admin sets a rate, readable by an invited carrier", async () => {
    const { tenderId } = await draftSeaTender(false);
    const headers = (await t.login("carrier-sea@example.test")).headers;
    const response = await t.app.inject({
      method: "GET",
      url: `/api/tenders/${tenderId}/exchange-rate`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toBeNull();
  });

  it("refuses a consultant and a carrier from changing the rate", async () => {
    const { tenderId } = await draftSeaTender(false);
    for (const email of [
      "staff-sea@example.test",
      "carrier-sea@example.test",
    ]) {
      const headers = (await t.login(email)).headers;
      const response = await t.app.inject({
        method: "PUT",
        url: `/api/tenders/${tenderId}/exchange-rate`,
        headers,
        payload: { dkkPerUsdTenThousandths: 73_000, expectedRevision: 0 },
      });
      expect(response.statusCode).toBe(403);
    }
  });

  it("lets the admin set and change the rate and reports a stale revision", async () => {
    const { tenderId } = await draftSeaTender(false);
    const url = `/api/tenders/${tenderId}/exchange-rate`;
    const headers = (await t.login("admin-sea@example.test")).headers;
    const put = (payload: object) =>
      t.app.inject({ method: "PUT", url, headers, payload });
    const first = await put({
      dkkPerUsdTenThousandths: 73_000,
      expectedRevision: 0,
    });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({
      revision: 1,
      dkkPerUsdTenThousandths: 73_000,
    });
    expect(
      (await put({ dkkPerUsdTenThousandths: 71_000, expectedRevision: 0 }))
        .statusCode,
    ).toBe(409);
    expect(
      (await put({ dkkPerUsdTenThousandths: 5, expectedRevision: 1 }))
        .statusCode,
    ).toBe(400);
    const read = await t.app.inject({
      method: "GET",
      url,
      headers: (await t.login("carrier-sea@example.test")).headers,
    });
    expect(read.json()).toMatchObject({
      revision: 1,
      dkkPerUsdTenThousandths: 73_000,
    });
  });

  it("refuses a template upload without a sign-in or that is not the template", async () => {
    const upload = (headers?: Record<string, string>) =>
      t.app.inject({
        method: "POST",
        url: "/api/sea-template/parse",
        headers: { ...headers, "content-type": "application/octet-stream" },
        payload: Buffer.from("not a workbook"),
      });
    expect((await upload()).statusCode).toBe(401);
    const signedIn = (await t.login("carrier-sea@example.test")).headers;
    const response = await upload(signedIn);
    expect(response.statusCode).toBe(422);
    expect(response.json().message).toMatch(/xlsx/);
  });

  describe("lanes", () => {
    const lanes = [
      {
        countryCode: "CN",
        city: "Shanghai",
        quantities: { dc20: 2, dc40: 0, hc40: 1, lclCbm: 0 },
      },
    ];

    async function createSeaTender() {
      const headers = (await t.login("admin-sea@example.test")).headers;
      const created = await t.app.inject({
        method: "POST",
        url: "/api/tenders",
        headers,
        payload: {
          draft: {
            name: "Sea tender",
            customerReference: "SEA-1",
            displayTimeZone: "Europe/Copenhagen",
            currency: "DKK",
            transportMode: "sea",
          },
        },
      });
      expect(created.statusCode).toBe(200);
      return { headers, tenderId: created.json().tender.id as string };
    }

    it("lets an admin save and read lanes and refuses a carrier", async () => {
      const { headers, tenderId } = await createSeaTender();
      const saved = await t.app.inject({
        method: "PUT",
        url: `/api/tenders/${tenderId}/sea-lanes`,
        headers,
        payload: { lanes, expectedRevision: 0 },
      });
      expect(saved.statusCode).toBe(200);
      expect(saved.json()).toMatchObject({ revision: 1 });
      const read = await t.app.inject({
        method: "GET",
        url: `/api/tenders/${tenderId}/sea-lanes`,
        headers,
      });
      expect(read.json().lanes[0]).toMatchObject({ city: "Shanghai" });
      const carrierHeaders = (await t.login("carrier-sea@example.test"))
        .headers;
      const refused = await t.app.inject({
        method: "PUT",
        url: `/api/tenders/${tenderId}/sea-lanes`,
        headers: carrierHeaders,
        payload: { lanes, expectedRevision: 1 },
      });
      expect(refused.statusCode).toBe(422);
    });

    it("rejects a duplicate lane and a stale revision", async () => {
      const { headers, tenderId } = await createSeaTender();
      const duplicate = await t.app.inject({
        method: "PUT",
        url: `/api/tenders/${tenderId}/sea-lanes`,
        headers,
        payload: { lanes: [...lanes, ...lanes], expectedRevision: 0 },
      });
      expect(duplicate.statusCode).toBe(422);
      await t.app.inject({
        method: "PUT",
        url: `/api/tenders/${tenderId}/sea-lanes`,
        headers,
        payload: { lanes, expectedRevision: 0 },
      });
      const stale = await t.app.inject({
        method: "PUT",
        url: `/api/tenders/${tenderId}/sea-lanes`,
        headers,
        payload: { lanes, expectedRevision: 0 },
      });
      expect(stale.statusCode).toBe(409);
    });
  });

  describe("bids", () => {
    it("refuses to open a sea tender without lanes", async () => {
      const { headers, tenderId, etag } = await draftSeaTender(false);
      await t.app.inject({
        method: "PUT",
        url: `/api/tenders/${tenderId}/exchange-rate`,
        headers: (await t.login("admin-sea@example.test")).headers,
        payload: { dkkPerUsdTenThousandths: 73_000, expectedRevision: 0 },
      });
      const response = await t.app.inject({
        method: "POST",
        url: `/api/tenders/${tenderId}/open`,
        headers,
        payload: { ifMatch: etag },
      });
      expect(response.statusCode).toBe(422);
      expect(response.json().message).toMatch(/lane/i);
    });

    it("runs open, sealed bid, close and comparison at the saved rate", async () => {
      const { headers, tenderId, laneId, etag } = await draftSeaTender(true);
      await t.app.inject({
        method: "PUT",
        url: `/api/tenders/${tenderId}/exchange-rate`,
        headers: (await t.login("admin-sea@example.test")).headers,
        payload: { dkkPerUsdTenThousandths: 70_000, expectedRevision: 0 },
      });
      const opened = await t.app.inject({
        method: "POST",
        url: `/api/tenders/${tenderId}/open`,
        headers,
        payload: { ifMatch: etag },
      });
      expect(opened.statusCode).toBe(200);

      const carrierHeaders = (await t.login("carrier-sea@example.test"))
        .headers;
      const bidBody = {
        carrierName: "Sea Carrier",
        departureFrequency: "Weekly",
        transitTime: "30 days",
        lanes: [
          {
            laneId,
            usdCents: { dc20: 100_000, dc40: null, hc40: null, lcl: null },
            charges,
          },
        ],
      };
      const submitted = await t.app.inject({
        method: "PUT",
        url: `/api/tenders/${tenderId}/sea-bid`,
        headers: carrierHeaders,
        payload: bidBody,
      });
      expect(submitted.json()).toEqual({ versionNumber: 1 });
      const mine = await t.app.inject({
        method: "GET",
        url: `/api/tenders/${tenderId}/sea-bid`,
        headers: carrierHeaders,
      });
      expect(mine.json().versionNumber).toBe(1);
      const staffEarly = await t.app.inject({
        method: "GET",
        url: `/api/tenders/${tenderId}/sea-comparison`,
        headers,
      });
      expect(staffEarly.statusCode).toBe(409);

      const current = (
        await t.app.inject({
          method: "GET",
          url: `/api/tenders/${tenderId}`,
          headers,
        })
      ).json();
      const closed = await t.app.inject({
        method: "POST",
        url: `/api/tenders/${tenderId}/close`,
        headers,
        payload: { ifMatch: current.etag },
      });
      expect(closed.statusCode).toBe(200);
      await t.app.inject({
        method: "PUT",
        url: `/api/tenders/${tenderId}/exchange-rate`,
        headers: (await t.login("admin-sea@example.test")).headers,
        payload: { dkkPerUsdTenThousandths: 60_000, expectedRevision: 1 },
      });
      const comparison = await t.app.inject({
        method: "GET",
        url: `/api/tenders/${tenderId}/sea-comparison`,
        headers,
      });
      expect(comparison.statusCode).toBe(200);
      expect(comparison.json().rateTenThousandths).toBe(70_000);
      expect(comparison.json().candidates[0].result.totalOre).toBe(1_400_000);
      const workbook = await t.app.inject({
        method: "GET",
        url: `/api/tenders/${tenderId}/sea-workbook`,
        headers,
      });
      expect(workbook.statusCode).toBe(200);
      expect(workbook.headers["content-type"]).toContain("spreadsheetml");
      expect(workbook.rawPayload.subarray(0, 2).toString()).toBe("PK");
      const pdf = await t.app.inject({
        method: "GET",
        url: `/api/tenders/${tenderId}/sea-comparison.pdf`,
        headers,
      });
      expect(pdf.statusCode).toBe(200);
      expect(pdf.headers["content-type"]).toBe("application/pdf");
      expect(pdf.rawPayload.subarray(0, 4).toString()).toBe("%PDF");

      const afterClose = (
        await t.app.inject({
          method: "GET",
          url: `/api/tenders/${tenderId}`,
          headers,
        })
      ).json();
      const awarded = await t.app.inject({
        method: "POST",
        url: `/api/tenders/${tenderId}/award`,
        headers,
        payload: {
          carrierCompanyId: carrierId,
          reason: "Lowest total",
          ifMatch: afterClose.etag,
        },
      });
      expect(awarded.statusCode).toBe(200);
      expect(awarded.json().tender.status).toBe("awarded");
    });
  });
});

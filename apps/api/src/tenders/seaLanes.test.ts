// These tests prove sea lanes are staff-written on draft sea tenders only, unique per
// country and city, and readable by invited carriers.

import { SEA_MAX_LANES, type SeaLaneInput } from "@freight-desk/shared";
import { describe, expect, it } from "vitest";
import type { AccessContext } from "../auth/permissions.ts";
import { permissions } from "../auth/permissions.ts";
import { Documents } from "../storage/documents.ts";
import { createMemoryStorage } from "../testing/memoryStorage.ts";
import { SeaLanesError, SeaLanesService } from "./seaLanes.ts";
import { TenderAccessError, TenderService } from "./service.ts";

const staff: AccessContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  organisationId: "slinkert-aaroe",
  role: "master",
};
const consultant: AccessContext = {
  ...staff,
  userId: "77777777-7777-4777-8777-777777777777",
  role: "consultant",
};
const invited: AccessContext = {
  userId: "22222222-2222-4222-8222-222222222222",
  organisationId: "33333333-3333-4333-8333-333333333333",
  role: "carrier",
};
const stranger: AccessContext = {
  userId: "44444444-4444-4444-8444-444444444444",
  organisationId: "55555555-5555-4555-8555-555555555555",
  role: "carrier",
};

const lane = (countryCode: string, city: string, dc20 = 1): SeaLaneInput => ({
  countryCode,
  city,
  quantities: { dc20, dc40: 0, hc40: 0, lclCbm: 0 },
});

async function setup(transportMode: "sea" | "road" = "sea") {
  const documents = new Documents(createMemoryStorage());
  const tenders = new TenderService({ documents, permissions });
  const created = await tenders.create(staff, {
    name: "Sea",
    customerReference: "S-1",
    displayTimeZone: "Europe/Copenhagen",
    currency: "DKK",
    transportMode,
  });
  const invitedTender = await tenders.invite(
    staff,
    created.tender.id,
    [invited.organisationId],
    created.etag,
  );
  return {
    tenders,
    lanes: new SeaLanesService({ documents, tenders }),
    tenderId: created.tender.id,
    etag: invitedTender.etag,
  };
}

describe("sea lanes", () => {
  it("saves lanes on a draft sea tender and assigns ids", async () => {
    const { lanes, tenderId } = await setup();
    expect(await lanes.get(staff, tenderId)).toBeNull();
    const saved = await lanes.save(
      staff,
      tenderId,
      [lane("DE", "Hamburg"), lane("CN", "Shanghai")],
      0,
    );
    expect(saved.revision).toBe(1);
    expect(saved.lanes.map((item) => item.city)).toEqual([
      "Hamburg",
      "Shanghai",
    ]);
    expect(new Set(saved.lanes.map((item) => item.id)).size).toBe(2);
    expect((await lanes.get(staff, tenderId))?.lanes).toHaveLength(2);
  });

  it("lets only a master account choose the countries and cities", async () => {
    const { lanes, tenderId } = await setup();
    await expect(
      lanes.save(consultant, tenderId, [lane("DE", "Hamburg")], 0),
    ).rejects.toBeInstanceOf(SeaLanesError);
    await expect(
      lanes.save(invited, tenderId, [lane("DE", "Hamburg")], 0),
    ).rejects.toBeInstanceOf(SeaLanesError);
    expect(await lanes.get(staff, tenderId)).toBeNull();
    const saved = await lanes.save(staff, tenderId, [lane("DE", "Hamburg")], 0);
    expect(saved.lanes).toHaveLength(1);
  });

  it("rejects the same country and city ignoring case and surrounding spaces", async () => {
    const { lanes, tenderId } = await setup();
    await expect(
      lanes.save(
        staff,
        tenderId,
        [lane("DE", "Hamburg"), lane("DE", " hamburg ")],
        0,
      ),
    ).rejects.toBeInstanceOf(SeaLanesError);
  });

  it("accepts the same city name in two countries", async () => {
    const { lanes, tenderId } = await setup();
    const saved = await lanes.save(
      staff,
      tenderId,
      [lane("US", "Portland"), lane("AU", "Portland")],
      0,
    );
    expect(saved.lanes).toHaveLength(2);
  });

  it("accepts accented and Chinese city names", async () => {
    const { lanes, tenderId } = await setup();
    const saved = await lanes.save(
      staff,
      tenderId,
      [lane("CN", "上海"), lane("FR", "Saint-Étienne")],
      0,
    );
    expect(saved.lanes.map((item) => item.city)).toEqual([
      "上海",
      "Saint-Étienne",
    ]);
  });

  it("rejects more lanes than the limit and an empty list", async () => {
    const { lanes, tenderId } = await setup();
    const many = Array.from({ length: SEA_MAX_LANES + 1 }, (_, index) =>
      lane("DE", `City ${index}`),
    );
    await expect(lanes.save(staff, tenderId, many, 0)).rejects.toThrow();
    await expect(lanes.save(staff, tenderId, [], 0)).rejects.toThrow();
  });

  it("refuses to save once the tender is open", async () => {
    const { lanes, tenders, tenderId, etag } = await setup();
    await lanes.save(staff, tenderId, [lane("DE", "Hamburg")], 0);
    await tenders.open(staff, tenderId, etag);
    await expect(
      lanes.save(staff, tenderId, [lane("DE", "Bremen")], 1),
    ).rejects.toBeInstanceOf(SeaLanesError);
  });

  it("refuses a road tender", async () => {
    const { lanes, tenderId } = await setup("road");
    await expect(
      lanes.save(staff, tenderId, [lane("DE", "Hamburg")], 0),
    ).rejects.toBeInstanceOf(SeaLanesError);
  });

  it("does not let a carrier save", async () => {
    const { lanes, tenderId } = await setup();
    await expect(
      lanes.save(invited, tenderId, [lane("DE", "Hamburg")], 0),
    ).rejects.toBeInstanceOf(SeaLanesError);
  });

  it("lets an invited carrier read and an uninvited carrier not", async () => {
    const { lanes, tenderId } = await setup();
    await lanes.save(staff, tenderId, [lane("DE", "Hamburg")], 0);
    expect((await lanes.get(invited, tenderId))?.lanes).toHaveLength(1);
    await expect(lanes.get(stranger, tenderId)).rejects.toBeInstanceOf(
      TenderAccessError,
    );
  });

  it("keeps a lane id when its country and city are unchanged", async () => {
    const { lanes, tenderId } = await setup();
    const first = await lanes.save(
      staff,
      tenderId,
      [lane("DE", "Hamburg", 1)],
      0,
    );
    const second = await lanes.save(
      staff,
      tenderId,
      [lane("DE", " HAMBURG", 5), lane("CN", "Shanghai")],
      1,
    );
    expect(second.revision).toBe(2);
    expect(second.lanes[0]?.id).toBe(first.lanes[0]?.id);
    expect(second.lanes[0]?.quantities.dc20).toBe(5);
  });
});

// These tests prove sea bids are sealed until close, cover every lane, and are compared
// at the exchange rate that was in force when the tender closed.

import type { SeaBidInput, SeaLanePrice } from "@freight-desk/shared";
import { describe, expect, it } from "vitest";
import type { AccessContext } from "../auth/permissions.ts";
import { permissions } from "../auth/permissions.ts";
import { Documents } from "../storage/documents.ts";
import { createMemoryStorage } from "../testing/memoryStorage.ts";
import { BidAccessError, BidStateError } from "./bidService.ts";
import { ExchangeRateService } from "./exchangeRate.ts";
import { SeaBidError, SeaBidService } from "./seaBids.ts";
import { SeaLanesService } from "./seaLanes.ts";
import { TenderAccessError, TenderService } from "./service.ts";

const staff: AccessContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  organisationId: "slinkert-aaroe",
  role: "consultant",
};
const master: AccessContext = {
  ...staff,
  userId: "66666666-6666-4666-8666-666666666666",
  role: "master",
};
const carrierA: AccessContext = {
  userId: "22222222-2222-4222-8222-222222222222",
  organisationId: "33333333-3333-4333-8333-333333333333",
  role: "carrier",
};
const carrierB: AccessContext = {
  userId: "44444444-4444-4444-8444-444444444444",
  organisationId: "55555555-5555-4555-8555-555555555555",
  role: "carrier",
};
const stranger: AccessContext = {
  userId: "77777777-7777-4777-8777-777777777777",
  organisationId: "88888888-8888-4888-8888-888888888888",
  role: "carrier",
};

const noCharges = {
  terminalPerCbm: 0,
  tadPer20ft: 0,
  terminalPerContainer: 0,
  blFee: 0,
  customs: 0,
  deliveryPerCbm: 0,
  deliveryPerContainer: 0,
};

async function setup(options: { rate?: boolean; open?: boolean } = {}) {
  const { rate = true, open = true } = options;
  const documents = new Documents(createMemoryStorage());
  const tenders = new TenderService({ documents, permissions });
  const rates = new ExchangeRateService({ documents });
  const lanes = new SeaLanesService({ documents, tenders });
  const bids = new SeaBidService({
    documents,
    permissions,
    tenders,
    lanes,
    rates,
  });
  const created = await tenders.create(staff, {
    name: "Sea",
    customerReference: "S-1",
    displayTimeZone: "Europe/Copenhagen",
    currency: "DKK",
    transportMode: "sea",
  });
  const tenderId = created.tender.id;
  const savedLanes = await lanes.save(
    master,
    tenderId,
    [
      {
        countryCode: "DE",
        city: "Hamburg",
        quantities: { dc20: 2, dc40: 0, hc40: 0, lclCbm: 0 },
      },
      {
        countryCode: "CN",
        city: "Shanghai",
        quantities: { dc20: 0, dc40: 0, hc40: 1, lclCbm: 0 },
      },
    ],
    0,
  );
  if (rate) {
    await rates.set(master, tenderId, {
      dkkPerUsdTenThousandths: 73_000,
      expectedRevision: 0,
    });
  }
  const invited = await tenders.invite(
    staff,
    tenderId,
    [carrierA.organisationId, carrierB.organisationId],
    created.etag,
  );
  if (open) await tenders.open(staff, tenderId, invited.etag);
  const [hamburg, shanghai] = savedLanes.lanes;
  const bid = (patch: { hc40?: number | null } = {}): SeaBidInput => ({
    carrierName: "Carrier",
    departureFrequency: "Weekly",
    transitTime: "30 days",
    lanes: [
      price(hamburg?.id ?? "", { dc20: 100_000 }),
      price(shanghai?.id ?? "", {
        hc40: patch.hc40 === undefined ? 200_000 : patch.hc40,
      }),
    ],
  });
  async function close() {
    const current = await tenders.get(staff, tenderId);
    await tenders.close(staff, tenderId, current.etag);
    await bids.freezeRate(staff, tenderId);
  }
  return {
    documents,
    tenders,
    rates,
    lanes,
    bids,
    tenderId,
    bid,
    close,
    savedLanes,
  };
}

function price(
  laneId: string,
  usdCents: Partial<SeaLanePrice["usdCents"]>,
): SeaLanePrice {
  return {
    laneId,
    usdCents: { dc20: null, dc40: null, hc40: null, lcl: null, ...usdCents },
    charges: noCharges,
  };
}

describe("sea bids", () => {
  it("lets an invited carrier submit a bid covering every lane", async () => {
    const { bids, tenderId, bid } = await setup();
    expect(await bids.submit(carrierA, tenderId, bid())).toEqual({
      versionNumber: 1,
    });
  });

  it("rejects a bid with an unknown lane id or a missing lane", async () => {
    const { bids, tenderId, bid } = await setup();
    const complete = bid();
    await expect(
      bids.submit(carrierA, tenderId, {
        ...complete,
        lanes: complete.lanes.slice(0, 1),
      }),
    ).rejects.toBeInstanceOf(SeaBidError);
    await expect(
      bids.submit(carrierA, tenderId, {
        ...complete,
        lanes: [
          ...complete.lanes.slice(0, 1),
          price("99999999-9999-4999-8999-999999999999", { hc40: 1 }),
        ],
      }),
    ).rejects.toBeInstanceOf(SeaBidError);
  });

  it("rejects a bid when the tender is not open", async () => {
    const { bids, tenderId, bid } = await setup({ open: false });
    await expect(bids.submit(carrierA, tenderId, bid())).rejects.toBeInstanceOf(
      BidStateError,
    );
  });

  it("refuses staff and an uninvited carrier", async () => {
    const { bids, tenderId, bid } = await setup();
    await expect(bids.submit(staff, tenderId, bid())).rejects.toBeInstanceOf(
      BidAccessError,
    );
    await expect(bids.submit(stranger, tenderId, bid())).rejects.toBeInstanceOf(
      TenderAccessError,
    );
  });

  it("makes a second submit version 2 and lets the carrier read it back", async () => {
    const { bids, tenderId, bid } = await setup();
    await bids.submit(carrierA, tenderId, bid());
    expect(
      await bids.submit(carrierA, tenderId, bid({ hc40: 150_000 })),
    ).toEqual({
      versionNumber: 2,
    });
    const mine = await bids.mine(carrierA, tenderId);
    expect(mine?.versionNumber).toBe(2);
    expect(mine?.lanes[1]?.usdCents.hc40).toBe(150_000);
  });

  it("keeps staff out of the comparison while the tender is open", async () => {
    const { bids, tenderId, bid } = await setup();
    await bids.submit(carrierA, tenderId, bid());
    await expect(bids.compare(staff, tenderId)).rejects.toBeInstanceOf(
      BidStateError,
    );
  });

  it("never shows one carrier's bid to another", async () => {
    const { bids, tenderId, bid } = await setup();
    await bids.submit(carrierA, tenderId, bid());
    expect(await bids.mine(carrierB, tenderId)).toBeNull();
    await expect(bids.compare(carrierB, tenderId)).rejects.toBeInstanceOf(
      BidAccessError,
    );
  });

  it("explains a missing rate and missing lanes before opening", async () => {
    const noRate = await setup({ rate: false, open: false });
    await expect(
      noRate.bids.assertReadyToOpen(staff, noRate.tenderId),
    ).rejects.toThrow(/exchange rate/i);
    const ready = await setup({ open: false });
    await expect(
      ready.bids.assertReadyToOpen(staff, ready.tenderId),
    ).resolves.toBeUndefined();

    const documents = new Documents(createMemoryStorage());
    const tenders = new TenderService({ documents, permissions });
    const rates = new ExchangeRateService({ documents });
    const lanes = new SeaLanesService({ documents, tenders });
    const bids = new SeaBidService({
      documents,
      permissions,
      tenders,
      lanes,
      rates,
    });
    const created = await tenders.create(staff, {
      name: "Empty",
      customerReference: "E-1",
      displayTimeZone: "Europe/Copenhagen",
      currency: "DKK",
      transportMode: "sea",
    });
    await rates.set(master, created.tender.id, {
      dkkPerUsdTenThousandths: 73_000,
      expectedRevision: 0,
    });
    await expect(
      bids.assertReadyToOpen(staff, created.tender.id),
    ).rejects.toThrow(/lane/i);
  });

  it("compares at the rate saved at close even after the admin changes it", async () => {
    const { bids, rates, tenderId, bid, close } = await setup();
    await bids.submit(carrierA, tenderId, bid());
    await close();
    await rates.set(master, tenderId, {
      dkkPerUsdTenThousandths: 60_000,
      expectedRevision: 1,
    });
    const comparison = await bids.compare(staff, tenderId);
    expect(comparison.rateTenThousandths).toBe(73_000);
    expect(comparison.candidates[0]?.result.totalOre).toBe(2_920_000);
    expect(comparison.candidates[0]?.bid.lanes).toHaveLength(2);
    expect(comparison.lanes).toHaveLength(2);
  });

  it("flags an incomplete bid and sorts it after complete ones", async () => {
    const { bids, tenderId, bid, close } = await setup();
    await bids.submit(carrierA, tenderId, bid({ hc40: null }));
    await bids.submit(carrierB, tenderId, bid());
    await close();
    const comparison = await bids.compare(staff, tenderId);
    expect(comparison.candidates.map((item) => item.carrierCompanyId)).toEqual([
      carrierB.organisationId,
      carrierA.organisationId,
    ]);
    expect(comparison.candidates[1]?.result.complete).toBe(false);
  });

  it("saves the rate once and keeps the first one", async () => {
    const { bids, rates, tenderId, bid, close } = await setup();
    await bids.submit(carrierA, tenderId, bid());
    await close();
    await rates.set(master, tenderId, {
      dkkPerUsdTenThousandths: 60_000,
      expectedRevision: 1,
    });
    await bids.freezeRate(staff, tenderId);
    expect((await bids.compare(staff, tenderId)).rateTenThousandths).toBe(
      73_000,
    );
  });

  it("lets staff award a complete bid but not an incomplete one", async () => {
    const { bids, tenderId, bid, close } = await setup();
    await bids.submit(carrierA, tenderId, bid({ hc40: null }));
    await bids.submit(carrierB, tenderId, bid());
    await close();
    await expect(
      bids.assertCanAward(staff, tenderId, carrierA.organisationId),
    ).rejects.toBeInstanceOf(BidStateError);
    await expect(
      bids.assertCanAward(staff, tenderId, carrierB.organisationId),
    ).resolves.toBeUndefined();
    await expect(
      bids.assertCanAward(staff, tenderId, stranger.organisationId),
    ).rejects.toBeInstanceOf(BidStateError);
  });
});

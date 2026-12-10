import type { Tender } from "@freight-desk/shared";
import { describe, expect, it } from "vitest";
import type { AccessContext } from "../auth/permissions.ts";
import { permissions } from "../auth/permissions.ts";
import { Documents } from "../storage/documents.ts";
import { StorageError } from "../storage/errors.ts";
import { createMemoryStorage } from "../testing/memoryStorage.ts";
import {
  TenderAccessError,
  TenderService,
  TenderStateError,
} from "./service.ts";

const staff: AccessContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  organisationId: "slinkert-aaroe",
  role: "consultant",
};
const carrierA: AccessContext = {
  userId: "22222222-2222-4222-8222-222222222222",
  organisationId: "33333333-3333-4333-8333-333333333333",
  role: "carrier",
};
const carrierB: AccessContext = {
  ...carrierA,
  userId: "44444444-4444-4444-8444-444444444444",
  organisationId: "55555555-5555-4555-8555-555555555555",
};

const input = {
  name: "Northern lanes",
  customerReference: "CUST-001",
  displayTimeZone: "Europe/Copenhagen",
  currency: "DKK" as const,
};

function setup() {
  const storage = createMemoryStorage();
  const documents = new Documents(storage);
  return {
    documents,
    tenders: new TenderService({ documents, permissions }),
  };
}

describe("tender workflow", () => {
  it("starts empty and persists a draft across reads", async () => {
    const { tenders } = setup();
    expect((await tenders.list(staff, { limit: 20 })).total).toBe(0);
    const saved = await tenders.create(staff, input);
    const refreshed = await tenders.get(staff, saved.tender.id);

    expect(refreshed).toMatchObject({
      etag: "1",
      tender: {
        status: "draft",
        name: input.name,
        deadlineUtc: null,
        vatRateBasisPoints: null,
        shipmentTemplate: null,
        shipmentBasis: null,
      },
    });
  });

  it("persists the selected delivery type", async () => {
    const { tenders } = setup();
    const saved = await tenders.create(staff, {
      ...input,
      deliveryType: "express",
    });
    expect(
      (await tenders.get(staff, saved.tender.id)).tender.deliveryType,
    ).toBe("express");
  });

  it("rejects a stale draft save without overwriting the newer revision", async () => {
    const { tenders } = setup();
    const first = await tenders.create(staff, input);
    const newer = await tenders.updateDraft(
      staff,
      first.tender.id,
      { ...input, name: "Updated lanes" },
      first.etag,
    );

    await expect(
      tenders.updateDraft(
        staff,
        first.tender.id,
        { ...input, name: "Stale overwrite" },
        first.etag,
      ),
    ).rejects.toBeInstanceOf(StorageError);
    expect((await tenders.get(staff, first.tender.id)).tender.name).toBe(
      newer.tender.name,
    );
  });

  it("filters and paginates the saved records on the service boundary", async () => {
    const { tenders } = setup();
    await tenders.create(staff, input);
    await tenders.create(staff, {
      ...input,
      name: "Southern lanes",
      customerReference: "CUST-002",
    });

    const filtered = await tenders.list(staff, {
      query: "CUST-002",
      limit: 20,
    });
    const firstPage = await tenders.list(staff, { limit: 1 });

    expect(filtered).toMatchObject({ total: 1, nextCursor: null });
    expect(firstPage).toMatchObject({ total: 2, nextCursor: 1 });
  });

  it("only lists explicitly invited tenders to the matching carrier", async () => {
    const { documents, tenders } = setup();
    const invited: Tender = {
      ...(await tenders.create(staff, input)).tender,
      invitedCarrierCompanyIds: [carrierA.organisationId],
    };
    await documents.putJson(
      staff,
      { kind: "tenders" },
      `tender-${invited.id}-r2.json`,
      { ...invited, revision: 2 },
    );

    expect((await tenders.list(carrierA, { limit: 20 })).items).toHaveLength(1);
    expect((await tenders.list(carrierB, { limit: 20 })).items).toHaveLength(0);
    await expect(tenders.get(carrierB, invited.id)).rejects.toBeInstanceOf(
      TenderAccessError,
    );
  });

  it("defaults a tender to road and keeps a chosen transport mode", async () => {
    const { tenders } = setup();
    const created = await tenders.create(staff, input);
    expect(created.tender.transportMode).toBe("road");
    const updated = await tenders.updateDraft(
      staff,
      created.tender.id,
      { ...input, transportMode: "air" },
      created.etag,
    );
    expect(
      (await tenders.get(staff, updated.tender.id)).tender.transportMode,
    ).toBe("air");
  });

  it("opens and closes a draft with revision checks", async () => {
    const { tenders } = setup();
    const created = await tenders.create(staff, input);

    const opened = await tenders.open(staff, created.tender.id, created.etag);
    expect(opened.tender.status).toBe("open");
    expect(opened.etag).toBe("2");

    const closed = await tenders.close(staff, created.tender.id, opened.etag);
    expect(closed.tender.status).toBe("closed");
    expect(closed.tender.closedAtUtc).not.toBeNull();
  });

  it("lets the title change after opening but keeps currency and delivery type fixed", async () => {
    const { tenders } = setup();
    const created = await tenders.create(staff, input);
    const opened = await tenders.open(staff, created.tender.id, created.etag);

    const renamed = await tenders.updateDraft(
      staff,
      created.tender.id,
      { ...input, name: "New title" },
      opened.etag,
    );
    expect(renamed.tender.name).toBe("New title");
    expect(renamed.tender.status).toBe("open");
    await expect(
      tenders.updateDraft(
        staff,
        created.tender.id,
        { ...input, currency: "EUR" },
        renamed.etag,
      ),
    ).rejects.toBeInstanceOf(TenderStateError);
  });

  it("lets only an administrator move a tender to any status", async () => {
    const { tenders } = setup();
    const admin: AccessContext = { ...staff, role: "master" };
    const created = await tenders.create(staff, input);
    const opened = await tenders.open(staff, created.tender.id, created.etag);
    const closed = await tenders.close(staff, created.tender.id, opened.etag);

    await expect(
      tenders.setStatus(staff, created.tender.id, closed.etag, "open"),
    ).rejects.toBeInstanceOf(TenderAccessError);
    const reopened = await tenders.setStatus(
      admin,
      created.tender.id,
      closed.etag,
      "open",
    );
    expect(reopened.tender).toMatchObject({
      status: "open",
      closedAtUtc: null,
    });
    const draft = await tenders.setStatus(
      admin,
      created.tender.id,
      reopened.etag,
      "draft",
    );
    expect(draft.tender).toMatchObject({ status: "draft", openedAtUtc: null });
    await expect(
      tenders.setStatus(admin, created.tender.id, draft.etag, "draft"),
    ).rejects.toBeInstanceOf(TenderStateError);
  });

  it("adds invited carriers without exposing other companies", async () => {
    const { tenders } = setup();
    const created = await tenders.create(staff, input);
    const invited = await tenders.invite(
      staff,
      created.tender.id,
      [carrierA.organisationId],
      created.etag,
    );

    expect(invited.tender.invitedCarrierCompanyIds).toEqual([
      carrierA.organisationId,
    ]);
    expect((await tenders.list(carrierA, { limit: 20 })).total).toBe(1);
    expect((await tenders.list(carrierB, { limit: 20 })).total).toBe(0);
  });
});

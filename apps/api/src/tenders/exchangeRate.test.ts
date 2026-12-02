// These tests prove the exchange rate is readable by everyone, writable only by the admin,
// and that a stale revision is a conflict instead of a silent overwrite.

import { describe, expect, it } from "vitest";
import type { AccessContext } from "../auth/permissions.ts";
import { Documents } from "../storage/documents.ts";
import { StorageError } from "../storage/errors.ts";
import { createMemoryStorage } from "../testing/memoryStorage.ts";
import {
  ExchangeRateAccessError,
  ExchangeRateService,
} from "./exchangeRate.ts";

const master: AccessContext = {
  userId: "66666666-6666-4666-8666-666666666666",
  organisationId: "slinkert-aaroe",
  role: "master",
};
const consultant: AccessContext = { ...master, role: "consultant" };
const carrier: AccessContext = {
  userId: "22222222-2222-4222-8222-222222222222",
  organisationId: "33333333-3333-4333-8333-333333333333",
  role: "carrier",
};

const TENDER = "44444444-4444-4444-8444-444444444444";

const service = () =>
  new ExchangeRateService({ documents: new Documents(createMemoryStorage()) });

describe("exchange rate", () => {
  it("returns null before a rate is set", async () => {
    expect(await service().get(carrier, TENDER)).toBeNull();
  });

  it("lets the admin set the first rate with expectedRevision 0", async () => {
    const rates = service();
    const saved = await rates.set(master, TENDER, {
      dkkPerUsdTenThousandths: 73_000,
      expectedRevision: 0,
    });
    expect(saved).toMatchObject({
      revision: 1,
      dkkPerUsdTenThousandths: 73_000,
      updatedByUserId: master.userId,
    });
    expect(saved.history).toHaveLength(1);
    expect(saved.history[0]).toMatchObject({
      revision: 1,
      from: null,
      to: 73_000,
    });
  });

  it("appends history and bumps the revision on a second change", async () => {
    const rates = service();
    await rates.set(master, TENDER, {
      dkkPerUsdTenThousandths: 73_000,
      expectedRevision: 0,
    });
    const second = await rates.set(master, TENDER, {
      dkkPerUsdTenThousandths: 70_500,
      expectedRevision: 1,
    });
    expect(second.revision).toBe(2);
    expect(second.history.map((entry) => [entry.from, entry.to])).toEqual([
      [null, 73_000],
      [73_000, 70_500],
    ]);
    expect((await rates.get(carrier, TENDER))?.dkkPerUsdTenThousandths).toBe(
      70_500,
    );
  });

  it("refuses a consultant and a carrier", async () => {
    const rates = service();
    const input = { dkkPerUsdTenThousandths: 73_000, expectedRevision: 0 };
    await expect(rates.set(consultant, TENDER, input)).rejects.toBeInstanceOf(
      ExchangeRateAccessError,
    );
    await expect(rates.set(carrier, TENDER, input)).rejects.toBeInstanceOf(
      ExchangeRateAccessError,
    );
    expect(await rates.get(master, TENDER)).toBeNull();
  });

  it("treats a stale expectedRevision as a conflict", async () => {
    const rates = service();
    await rates.set(master, TENDER, {
      dkkPerUsdTenThousandths: 73_000,
      expectedRevision: 0,
    });
    await expect(
      rates.set(master, TENDER, {
        dkkPerUsdTenThousandths: 71_000,
        expectedRevision: 0,
      }),
    ).rejects.toBeInstanceOf(StorageError);
    expect((await rates.get(master, TENDER))?.dkkPerUsdTenThousandths).toBe(
      73_000,
    );
  });

  it("treats an expectedRevision ahead of the stored one as a conflict", async () => {
    const rates = service();
    await expect(
      rates.set(master, TENDER, {
        dkkPerUsdTenThousandths: 73_000,
        expectedRevision: 3,
      }),
    ).rejects.toBeInstanceOf(StorageError);
    expect(await rates.get(master, TENDER)).toBeNull();
  });

  it("rejects a rate below 1.0000 and above 99.9999", async () => {
    const rates = service();
    for (const value of [9_999, 1_000_000]) {
      await expect(
        rates.set(master, TENDER, {
          dkkPerUsdTenThousandths: value,
          expectedRevision: 0,
        }),
      ).rejects.toThrow();
    }
  });
});

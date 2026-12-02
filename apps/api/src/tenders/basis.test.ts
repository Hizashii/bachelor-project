// These tests prove the shipment basis is staff-only, versioned, and read from the workbook.

import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { AccessContext } from "../auth/permissions.ts";
import { permissions } from "../auth/permissions.ts";
import { Documents } from "../storage/documents.ts";
import { createMemoryStorage } from "../testing/memoryStorage.ts";
import { BasisAccessError, ShipmentBasisService } from "./basis.ts";
import { parseBasisWorkbook } from "./basisWorkbook.ts";
import { TenderService } from "./service.ts";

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
const carrier: AccessContext = {
  userId: "22222222-2222-4222-8222-222222222222",
  organisationId: "33333333-3333-4333-8333-333333333333",
  role: "carrier",
};

async function setup() {
  const documents = new Documents(createMemoryStorage());
  const tenders = new TenderService({ documents, permissions });
  const created = await tenders.create(staff, {
    name: "Basis",
    customerReference: "B-1",
    displayTimeZone: "Europe/Copenhagen",
    currency: "DKK",
  });
  return {
    basis: new ShipmentBasisService({ documents, tenders }),
    tenderId: created.tender.id,
  };
}

describe("shipment basis for carriers", () => {
  const rows = [
    { label: "0-1 kg", numberOfShipments: 40, economyShareBasisPoints: 5_000 },
  ];

  it("shows the volumes to an invited carrier and refuses one that was not invited", async () => {
    const documents = new Documents(createMemoryStorage());
    const tenders = new TenderService({ documents, permissions });
    const created = await tenders.create(staff, {
      name: "Basis",
      customerReference: "B-1",
      displayTimeZone: "Europe/Copenhagen",
      currency: "DKK",
    });
    const basis = new ShipmentBasisService({ documents, tenders });
    await basis.save(
      master,
      created.tender.id,
      [{ countryCode: "DE", rows }],
      0,
    );

    await expect(
      basis.getForViewer(carrier, created.tender.id),
    ).rejects.toThrow();
    await expect(basis.get(carrier, created.tender.id)).rejects.toBeInstanceOf(
      BasisAccessError,
    );

    await tenders.invite(
      staff,
      created.tender.id,
      [carrier.organisationId],
      created.etag,
    );
    const seen = await basis.getForViewer(carrier, created.tender.id);
    expect(seen?.countries[0]?.rows).toEqual(rows);
    await expect(
      basis.getForViewer(carrier, "99999999-9999-4999-8999-999999999999"),
    ).rejects.toThrow();
  });
});

describe("shipment basis", () => {
  it("saves new revisions, keeps only countries with shipments, and refuses a stale save", async () => {
    const { basis, tenderId } = await setup();
    expect(await basis.get(staff, tenderId)).toBeNull();

    const rows = [
      {
        label: "0-1 kg",
        numberOfShipments: 40,
        economyShareBasisPoints: 5_000,
      },
    ];
    const first = await basis.save(
      master,
      tenderId,
      [
        { countryCode: "DE", rows },
        {
          countryCode: "SE",
          rows: [
            {
              label: "0-1 kg",
              numberOfShipments: 0,
              economyShareBasisPoints: 0,
            },
          ],
        },
      ],
      0,
    );
    expect(first.revision).toBe(1);
    expect(first.countries.map((c) => c.countryCode)).toEqual(["DE"]);

    await expect(basis.save(staff, tenderId, [], 0)).rejects.toThrow(/Reload/);
    const second = await basis.save(staff, tenderId, first.countries, 1);
    expect((await basis.get(staff, tenderId))?.revision).toBe(second.revision);
  });

  it("persists editable raw shipment rows with the tender revision", async () => {
    const { basis, tenderId } = await setup();
    const rawShipments = [
      {
        id: "DE:raw-1",
        countryCode: "DE",
        label: "0-1 kg",
        numberOfShipments: 7,
        economyShareBasisPoints: 2_500,
      },
    ];
    await basis.save(
      master,
      tenderId,
      [
        {
          countryCode: "DE",
          rows: [
            {
              label: "0-1 kg",
              numberOfShipments: 7,
              economyShareBasisPoints: 2_500,
            },
          ],
        },
      ],
      0,
      rawShipments,
    );

    expect((await basis.get(staff, tenderId))?.rawShipments).toEqual(
      rawShipments,
    );
  });

  it("prevents normal staff from changing the Economy percentage", async () => {
    const { basis, tenderId } = await setup();
    const rawShipments = [
      {
        id: "DE:raw-1",
        countryCode: "DE",
        label: "0-1 kg",
        numberOfShipments: 7,
        economyShareBasisPoints: 2_500,
      },
    ];
    const first = await basis.save(
      master,
      tenderId,
      [
        {
          countryCode: "DE",
          rows: [
            {
              label: "0-1 kg",
              numberOfShipments: 7,
              economyShareBasisPoints: 2_500,
            },
          ],
        },
      ],
      0,
      rawShipments,
    );
    await expect(
      basis.save(
        staff,
        tenderId,
        [
          {
            countryCode: "DE",
            rows: [
              {
                label: "0-1 kg",
                numberOfShipments: 8,
                economyShareBasisPoints: 2_501,
              },
            ],
          },
        ],
        first.revision,
        [
          {
            ...rawShipments[0]!,
            numberOfShipments: 8,
            economyShareBasisPoints: 2_501,
          },
        ],
      ),
    ).rejects.toThrow(/Only a master account/);
  });

  it("lets a consultant add a shipment row only with an Economy percentage already used in that country", async () => {
    const { basis, tenderId } = await setup();
    const row = (id: string, countryCode: string, share: number) => ({
      id,
      countryCode,
      label: "0-1 kg",
      numberOfShipments: 5,
      economyShareBasisPoints: share,
    });
    const grouped = [
      {
        countryCode: "DE",
        rows: [
          {
            label: "0-1 kg",
            numberOfShipments: 5,
            economyShareBasisPoints: 2_500,
          },
        ],
      },
    ];
    const first = await basis.save(master, tenderId, grouped, 0, [
      row("DE:raw-1", "DE", 2_500),
    ]);
    const add = (extra: ReturnType<typeof row>) =>
      basis.save(staff, tenderId, grouped, first.revision, [
        row("DE:raw-1", "DE", 2_500),
        extra,
      ]);

    await expect(add(row("DE:raw-2", "DE", 4_000))).rejects.toThrow(
      /Only a master account/,
    );
    await expect(add(row("SE:raw-1", "SE", 2_500))).rejects.toThrow(
      /Only a master account/,
    );
    const saved = await add(row("DE:raw-2", "DE", 2_500));
    expect(saved.rawShipments.map((item) => item.id)).toEqual([
      "DE:raw-1",
      "DE:raw-2",
    ]);
  });

  it("is not visible to carriers", async () => {
    const { basis, tenderId } = await setup();
    await expect(basis.get(carrier, tenderId)).rejects.toBeInstanceOf(
      BasisAccessError,
    );
  });
});

describe("shipment basis workbook", () => {
  async function workbook(share: unknown) {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet("DK-DE");
    sheet.getCell("B14").value = "0-1 kg";
    sheet.getCell("E14").value = 120;
    sheet.getCell("J14").value = share as number;
    book.addWorksheet("DK-SE");
    return (await book.xlsx.writeBuffer()) as never;
  }

  it("reads shipments from column E and the economy share from column J", async () => {
    const fraction = await parseBasisWorkbook(await workbook(0.4));
    expect(fraction).toEqual([
      {
        countryCode: "DE",
        rows: [
          {
            label: "0-1 kg",
            numberOfShipments: 120,
            economyShareBasisPoints: 4_000,
          },
        ],
      },
    ]);
    const percent = await parseBasisWorkbook(await workbook(40));
    expect(percent[0]?.rows[0]?.economyShareBasisPoints).toBe(4_000);
  });

  it("refuses a row with shipments but no economy share", async () => {
    await expect(parseBasisWorkbook(await workbook(null))).rejects.toThrow(
      /DK-DE row 14/,
    );
  });
});

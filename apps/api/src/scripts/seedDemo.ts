// Fills the app with showcase data: three sea import tenders using the standard ports of
// S&A's Import Sea templates, with carrier prices already submitted on one of them.
// Run with: npm run seed:demo      (inside the server container: see docs/GO_LIVE.md)
// Running it again changes nothing once the demo tenders exist.

import {
  type SeaBidInput,
  type SeaLaneInput,
  STANDARD_SEA_PORTS,
} from "@freight-desk/shared";
import { type AccessContext, permissions } from "../auth/permissions.ts";
import { loadApiEnvironment } from "../config/env.ts";
import { Accounts } from "../db/accounts.ts";
import { createDatabase, verifyDatabase } from "../db/pool.ts";
import { createStorage } from "../index.ts";
import { Documents } from "../storage/documents.ts";
import { ExchangeRateService } from "../tenders/exchangeRate.ts";
import { SeaBidService } from "../tenders/seaBids.ts";
import { SeaLanesService } from "../tenders/seaLanes.ts";
import { TenderService } from "../tenders/service.ts";

const RATE = 73_000;
const CHARGES_DKK = {
  terminalPerCbm: 95,
  tadPer20ft: 150,
  terminalPerContainer: 1_450,
  blFee: 650,
  customs: 450,
  deliveryPerCbm: 90,
  deliveryPerContainer: 3_200,
};
// Typical 20' DC price in USD per origin country, so the demo prices look believable.
const BASE_USD: Record<string, number> = {
  BD: 1_900,
  CN: 1_150,
  ID: 1_800,
  IN: 1_700,
  JP: 1_500,
  KR: 1_450,
  LK: 1_750,
  MY: 1_400,
  PH: 1_950,
  PK: 1_850,
  SG: 1_300,
  TH: 1_500,
  TR: 1_350,
  TW: 1_300,
  VN: 1_600,
};
const CARRIER_FACTORS = [1, 0.95, 1.06];
const CARRIER_NAMES = [
  "Demo Carrier North",
  "Demo Carrier South",
  "Demo Carrier East",
];

// A small repeatable pseudo random number in [0, 1), so every run makes the same demo.
const noise = (seed: number) => ((seed * 9301 + 49297) % 233280) / 233280;

function lanesFor(countries: string[]): SeaLaneInput[] {
  return countries.flatMap((countryCode) =>
    (STANDARD_SEA_PORTS[countryCode] ?? []).map((city, index) => {
      const seed = countryCode.charCodeAt(0) * 31 + index * 7;
      return {
        countryCode,
        city,
        quantities: {
          dc20: 4 + Math.floor(noise(seed) * 40),
          dc40: Math.floor(noise(seed + 1) * 30),
          hc40: Math.floor(noise(seed + 2) * 25),
          lclCbm: Math.floor(noise(seed + 3) * 200),
        },
      };
    }),
  );
}

function bidFor(
  carrier: number,
  lanes: { id: string; countryCode: string }[],
): SeaBidInput {
  const factor = CARRIER_FACTORS[carrier] ?? 1;
  return {
    carrierName: CARRIER_NAMES[carrier] ?? "Demo Carrier",
    departureFrequency: carrier === 1 ? "Twice weekly" : "Weekly",
    transitTime: `${28 + carrier * 3} days`,
    lanes: lanes.map((lane, index) => {
      const usd20 = Math.round(
        (BASE_USD[lane.countryCode] ?? 1_600) *
          factor *
          (0.96 + noise(index * 13 + carrier) * 0.08),
      );
      return {
        laneId: lane.id,
        usdCents: {
          dc20: usd20 * 100,
          dc40: Math.round(usd20 * 1.7) * 100,
          hc40: Math.round(usd20 * 1.78) * 100,
          lcl: Math.round(usd20 / 22) * 100,
        },
        charges: Object.fromEntries(
          Object.entries(CHARGES_DKK).map(([key, dkk]) => [key, dkk * 100]),
        ) as SeaBidInput["lanes"][number]["charges"],
      };
    }),
  };
}

async function ensureCarriers(accounts: Accounts) {
  const existing = await accounts.listCarriers();
  const carriers = [...existing];
  for (const name of CARRIER_NAMES.slice(existing.length)) {
    carriers.push({
      ...(await accounts.createCarrier(name, name)),
      status: "active",
    });
  }
  return carriers.slice(0, CARRIER_NAMES.length);
}

async function seed(): Promise<void> {
  const environment = loadApiEnvironment();
  const database = createDatabase(environment.DATABASE_URL);
  try {
    await verifyDatabase(database);
    const accounts = new Accounts(database);
    const master = (await accounts.listUsers()).find(
      (user) => user.role === "master",
    );
    if (!master) throw new Error("Create the administrator first.");
    const carriers = await ensureCarriers(accounts);
    const staff: AccessContext = {
      userId: master.id,
      organisationId: "slinkert-aaroe",
      role: "master",
    };
    const storage = createStorage(environment);
    await storage.ensureInitialFolders();
    const documents = new Documents(storage);
    await run({ documents, staff, carriers: carriers.map((c) => c.id) });
  } finally {
    await database.end();
  }
}

async function run(input: {
  documents: Documents;
  staff: AccessContext;
  carriers: string[];
}): Promise<void> {
  const { documents, staff } = input;
  const tenders = new TenderService({ documents, permissions });
  const lanesService = new SeaLanesService({ documents, tenders });
  const rates = new ExchangeRateService({ documents });
  const bids = new SeaBidService({
    documents,
    permissions,
    tenders,
    lanes: lanesService,
    rates,
  });
  const existing = (await tenders.list(staff, { limit: 500 })).items;
  const make = async (
    name: string,
    countries: string[],
    stage: "draft" | "open" | "closed",
  ) => {
    if (existing.some((item) => item.tender.name === name)) {
      console.log(`${name}: already there`);
      return;
    }
    const created = await tenders.create(staff, {
      name,
      customerReference: "DEMO",
      displayTimeZone: "Europe/Copenhagen",
      currency: "DKK",
      transportMode: "sea",
    });
    const id = created.tender.id;
    const saved = await lanesService.save(staff, id, lanesFor(countries), 0);
    await rates.set(staff, id, {
      dkkPerUsdTenThousandths: RATE,
      expectedRevision: 0,
    });
    console.log(`${name}: ${saved.lanes.length} origins`);
    if (stage === "draft") return;
    let etag = (await tenders.invite(staff, id, input.carriers, created.etag))
      .etag;
    await bids.assertReadyToOpen(staff, id);
    etag = (await tenders.open(staff, id, etag)).etag;
    if (stage === "open") return;
    await submitBids(id, saved.lanes);
    if (stage === "closed") {
      await tenders.close(staff, id, etag);
      await bids.freezeRate(staff, id);
    }
  };
  const submitBids = async (
    tenderId: string,
    lanes: { id: string; countryCode: string }[],
  ) => {
    for (const [index, carrierId] of input.carriers.entries()) {
      const context: AccessContext = {
        userId: carrierId,
        organisationId: carrierId,
        role: "carrier",
      };
      await bids.submit(context, tenderId, bidFor(index, lanes));
    }
  };
  await make(
    "Sea import Asia 2027 (demo)",
    Object.keys(STANDARD_SEA_PORTS),
    "closed",
  );
  await make("Sea import China (demo, open for bids)", ["CN"], "open");
  await make(
    "Sea import India and Vietnam (demo draft)",
    ["IN", "VN"],
    "draft",
  );
}

seed().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

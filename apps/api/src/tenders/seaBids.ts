// Sealed sea import bids: one price set per lane from each invited carrier, kept as numbered
// versions. Totals are calculated here, never taken from the carrier. The exchange rate in
// force when the tender closes is saved, so a comparison does not move when the admin
// changes the rate later.

import {
  calculateSeaBid,
  type SeaBid,
  type SeaLane,
  seaBidInputSchema,
  seaBidSchema,
} from "@freight-desk/shared";
import { z } from "zod";
import type { AccessContext, PermissionChecker } from "../auth/permissions.ts";
import type { Documents } from "../storage/documents.ts";
import { StorageError } from "../storage/errors.ts";
import { assertOpen, BidAccessError, BidStateError } from "./bidService.ts";
import type { ExchangeRateService } from "./exchangeRate.ts";
import type { SeaLanesService } from "./seaLanes.ts";
import type { SavedTender, TenderService } from "./service.ts";

const BID_PREFIX = "sea-bid-";
const BID_PATTERN = /^sea-bid-.+-v(\d+)\.json$/i;
const RATE_PREFIX = "sea-rate-";

const savedRateSchema = z
  .object({
    rateTenThousandths: z.number().int(),
    frozenAtUtc: z.string(),
  })
  .strict();

export type SeaComparison = {
  tenderId: string;
  rateTenThousandths: number;
  lanes: SeaLane[];
  candidates: {
    carrierCompanyId: string;
    carrierName: string;
    versionNumber: number;
    bid: SeaBid;
    result: ReturnType<typeof calculateSeaBid>;
  }[];
};

export class SeaBidError extends Error {}

type Dependencies = {
  documents: Documents;
  permissions: PermissionChecker;
  tenders: TenderService;
  lanes: SeaLanesService;
  rates: ExchangeRateService;
};

export class SeaBidService {
  private readonly deps: Dependencies;

  constructor(deps: Dependencies) {
    this.deps = deps;
  }

  async submit(
    context: AccessContext,
    tenderId: string,
    input: unknown,
  ): Promise<{ versionNumber: number }> {
    this.allowBid(context);
    const saved = await this.deps.tenders.get(context, tenderId);
    this.assertSea(saved);
    assertOpen(saved.tender);
    const parsed = seaBidInputSchema.parse(input);
    const lanes = await this.deps.lanes.get(context, tenderId);
    const laneIds = new Set((lanes?.lanes ?? []).map((lane) => lane.id));
    const priced = new Set(parsed.lanes.map((price) => price.laneId));
    if (
      laneIds.size === 0 ||
      priced.size !== parsed.lanes.length ||
      priced.size !== laneIds.size ||
      [...priced].some((id) => !laneIds.has(id))
    ) {
      throw new SeaBidError(
        "Give a price for every lane of the tender, once each.",
      );
    }
    const previous = await this.latestForCarrier(context, tenderId);
    const bid: SeaBid = {
      ...parsed,
      tenderId,
      carrierCompanyId: context.organisationId,
      versionNumber: (previous?.versionNumber ?? 0) + 1,
      submittedAtUtc: new Date().toISOString(),
    };
    await this.deps.documents.putJson(
      context,
      { kind: "tender", tenderId },
      `${BID_PREFIX}${context.organisationId}-v${bid.versionNumber}.json`,
      bid,
    );
    return { versionNumber: bid.versionNumber };
  }

  // A carrier's own latest bid; nobody else's is ever returned.
  async mine(context: AccessContext, tenderId: string): Promise<SeaBid | null> {
    this.allowBid(context);
    const saved = await this.deps.tenders.get(context, tenderId);
    this.assertSea(saved);
    return this.latestForCarrier(context, tenderId);
  }

  async assertReadyToOpen(
    context: AccessContext,
    tenderId: string,
  ): Promise<void> {
    if (!(await this.deps.rates.get(context, tenderId))) {
      throw new SeaBidError(
        "Set the exchange rate before opening a sea tender.",
      );
    }
    const lanes = await this.deps.lanes.get(context, tenderId);
    if (!lanes || lanes.lanes.length === 0) {
      throw new SeaBidError(
        "Add at least one lane before opening a sea tender.",
      );
    }
  }

  // Saves the rate at close. The first saved rate stays; calling again changes nothing.
  async freezeRate(context: AccessContext, tenderId: string): Promise<number> {
    const existing = await this.readSavedRate(context, tenderId);
    if (existing !== null) return existing;
    const rate = await this.deps.rates.get(context, tenderId);
    if (!rate) throw new SeaBidError("The exchange rate is not set.");
    try {
      await this.deps.documents.putJson(
        context,
        { kind: "tender", tenderId },
        `${RATE_PREFIX}${tenderId}.json`,
        {
          rateTenThousandths: rate.dkkPerUsdTenThousandths,
          frozenAtUtc: new Date().toISOString(),
        },
      );
    } catch (error) {
      if (!(error instanceof StorageError) || error.code !== "conflict")
        throw error;
      return (
        (await this.readSavedRate(context, tenderId)) ??
        rate.dkkPerUsdTenThousandths
      );
    }
    return rate.dkkPerUsdTenThousandths;
  }

  async compare(
    context: AccessContext,
    tenderId: string,
  ): Promise<SeaComparison> {
    const saved = await this.deps.tenders.get(context, tenderId);
    if (context.role === "carrier")
      throw new BidAccessError("Bids are sealed.");
    this.assertSea(saved);
    if (saved.tender.status === "open" || saved.tender.status === "draft") {
      throw new BidStateError("Close the tender before comparing bids.");
    }
    const lanes = (await this.deps.lanes.get(context, tenderId))?.lanes ?? [];
    const rate = await this.freezeRate(context, tenderId);
    const candidates = (await this.latestBids(context, tenderId)).map(
      (bid) => ({
        carrierCompanyId: bid.carrierCompanyId,
        carrierName: bid.carrierName,
        versionNumber: bid.versionNumber,
        bid,
        result: calculateSeaBid(lanes, bid, rate),
      }),
    );
    candidates.sort((left, right) => {
      if (left.result.complete !== right.result.complete) {
        return left.result.complete ? -1 : 1;
      }
      return (
        left.result.totalOre - right.result.totalOre ||
        left.carrierCompanyId.localeCompare(right.carrierCompanyId)
      );
    });
    return { tenderId, rateTenThousandths: rate, lanes, candidates };
  }

  // Staff may only award a carrier whose bid prices every lane.
  async assertCanAward(
    context: AccessContext,
    tenderId: string,
    carrierCompanyId: string,
  ): Promise<void> {
    const { candidates } = await this.compare(context, tenderId);
    const candidate = candidates.find(
      (item) => item.carrierCompanyId === carrierCompanyId,
    );
    if (!candidate) {
      throw new BidStateError("That carrier has not submitted a bid.");
    }
    if (!candidate.result.complete) {
      throw new BidStateError("That bid is missing prices for some lanes.");
    }
  }

  private async readSavedRate(
    context: AccessContext,
    tenderId: string,
  ): Promise<number | null> {
    const files = await this.deps.documents.list(
      context,
      { kind: "tender", tenderId },
      `${RATE_PREFIX}${tenderId}`,
    );
    const file = files[0];
    if (!file) return null;
    return savedRateSchema.parse(
      await this.deps.documents.readJson(context, file.id),
    ).rateTenThousandths;
  }

  private async latestForCarrier(
    context: AccessContext,
    tenderId: string,
  ): Promise<SeaBid | null> {
    const files = await this.deps.documents.list(
      context,
      { kind: "tender", tenderId },
      `${BID_PREFIX}${context.organisationId}-v`,
    );
    const bids = await Promise.all(
      files.map(async (file) =>
        seaBidSchema.parse(
          await this.deps.documents.readJson(context, file.id),
        ),
      ),
    );
    return bids.sort((a, b) => b.versionNumber - a.versionNumber)[0] ?? null;
  }

  private async latestBids(
    context: AccessContext,
    tenderId: string,
  ): Promise<SeaBid[]> {
    const files = await this.deps.documents.list(
      context,
      { kind: "tender", tenderId },
      BID_PREFIX,
    );
    const latest = new Map<string, SeaBid>();
    for (const file of files) {
      if (!BID_PATTERN.test(file.name)) continue;
      const bid = seaBidSchema.parse(
        await this.deps.documents.readJson(context, file.id),
      );
      const current = latest.get(bid.carrierCompanyId);
      if (!current || bid.versionNumber > current.versionNumber) {
        latest.set(bid.carrierCompanyId, bid);
      }
    }
    return [...latest.values()];
  }

  private assertSea(saved: SavedTender): void {
    if (saved.tender.transportMode !== "sea") {
      throw new SeaBidError("This is not a sea import tender.");
    }
  }

  private allowBid(context: AccessContext): void {
    if (
      context.role !== "carrier" ||
      !this.deps.permissions.can(context, "tender:bid", {
        organisationId: context.organisationId,
      })
    ) {
      throw new BidAccessError("Only an invited carrier can submit a bid.");
    }
  }
}

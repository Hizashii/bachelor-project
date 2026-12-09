// The origin lanes of a sea import tender: country, city and 12-month quantities.
// Staff write them while the tender is a draft; invited carriers read them to price each lane.
// Every save is a new numbered file, so an old revision is never overwritten.

import { randomUUID } from "node:crypto";
import {
  SEA_MAX_LANES,
  type SeaLane,
  seaLaneInputSchema,
  seaLaneKey,
  seaLaneSchema,
} from "@freight-desk/shared";
import { z } from "zod";
import type { AccessContext } from "../auth/permissions.ts";
import type { Documents } from "../storage/documents.ts";
import { StorageError } from "../storage/errors.ts";
import type { TenderService } from "./service.ts";

const LANES_PREFIX = "sea-lanes-";
const LANES_PATTERN = /^sea-lanes-[0-9a-f-]{36}-r(\d+)\.json$/i;

const seaLanesSchema = z
  .object({
    tenderId: z.string().uuid(),
    revision: z.number().int().min(1),
    updatedAtUtc: z.string(),
    lanes: z.array(seaLaneSchema).max(SEA_MAX_LANES),
  })
  .strict();

const laneListSchema = z.array(seaLaneInputSchema).min(1).max(SEA_MAX_LANES);

export type SeaLanes = z.infer<typeof seaLanesSchema>;

export class SeaLanesError extends Error {}

type Dependencies = { documents: Documents; tenders: TenderService };

export class SeaLanesService {
  private readonly deps: Dependencies;

  constructor(deps: Dependencies) {
    this.deps = deps;
  }

  // Staff and invited carriers can read; only a master account can change the lanes.
  async get(
    context: AccessContext,
    tenderId: string,
  ): Promise<SeaLanes | null> {
    await this.deps.tenders.get(context, tenderId);
    return this.readLatest(context, tenderId);
  }

  async save(
    context: AccessContext,
    tenderId: string,
    input: unknown,
    expectedRevision: number,
  ): Promise<SeaLanes> {
    if (context.role !== "master") {
      throw new SeaLanesError(
        "Only an admin can choose the countries and cities.",
      );
    }
    const { tender } = await this.deps.tenders.get(context, tenderId);
    if (tender.transportMode !== "sea") {
      throw new SeaLanesError("Lanes belong to sea import tenders.");
    }
    if (tender.status !== "draft") {
      throw new SeaLanesError(
        "The lanes can only change while the tender is a draft.",
      );
    }
    const lanes = laneListSchema.parse(input);
    const keys = new Set(
      lanes.map((lane) => seaLaneKey(lane.countryCode, lane.city)),
    );
    if (keys.size !== lanes.length) {
      throw new SeaLanesError("Each country and city can only be listed once.");
    }
    const current = await this.readLatest(context, tenderId);
    if ((current?.revision ?? 0) !== expectedRevision) {
      throw new StorageError("conflict", "Reload before saving again.");
    }
    const previous = new Map(
      (current?.lanes ?? []).map((lane) => [
        seaLaneKey(lane.countryCode, lane.city),
        lane.id,
      ]),
    );
    const saved: SeaLanes = {
      tenderId,
      revision: expectedRevision + 1,
      updatedAtUtc: new Date().toISOString(),
      lanes: lanes.map(
        (lane): SeaLane => ({
          ...lane,
          id:
            previous.get(seaLaneKey(lane.countryCode, lane.city)) ??
            randomUUID(),
        }),
      ),
    };
    await this.deps.documents.putJson(
      context,
      { kind: "tender", tenderId },
      `${LANES_PREFIX}${tenderId}-r${saved.revision}.json`,
      saved,
    );
    return saved;
  }

  private async readLatest(
    context: AccessContext,
    tenderId: string,
  ): Promise<SeaLanes | null> {
    const files = await this.deps.documents.list(
      context,
      { kind: "tender", tenderId },
      `${LANES_PREFIX}${tenderId}-r`,
    );
    const latest = files
      .map((file) => ({
        file,
        revision: Number(LANES_PATTERN.exec(file.name)?.[1] ?? 0),
      }))
      .filter((item) => item.revision > 0)
      .sort((a, b) => b.revision - a.revision)[0];
    if (!latest) return null;
    return seaLanesSchema.parse(
      await this.deps.documents.readJson(context, latest.file.id),
    );
  }
}

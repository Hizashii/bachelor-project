// The DKK per USD exchange rate of one sea import tender. Anyone who can open the tender reads it;
// only a master account changes it. Every change is a new numbered file that carries the
// full history, so a stale revision is a storage conflict instead of a silent overwrite.

import {
  exchangeRateInputSchema,
  MAX_RATE,
  MIN_RATE,
} from "@freight-desk/shared";
import { z } from "zod";
import type { AccessContext } from "../auth/permissions.ts";
import type { Documents } from "../storage/documents.ts";
import { StorageError } from "../storage/errors.ts";

const RATE_PATTERN = /^exchange-rate-[0-9a-f-]{36}-r(\d+)\.json$/i;

const rateFiles = (tenderId: string) => ({ kind: "tender", tenderId }) as const;
const ratePrefix = (tenderId: string) => `exchange-rate-${tenderId}-r`;

const historyEntrySchema = z
  .object({
    revision: z.number().int().min(1),
    from: z.number().int().nullable(),
    to: z.number().int().min(MIN_RATE).max(MAX_RATE),
    changedAtUtc: z.string(),
    changedByUserId: z.string(),
  })
  .strict();

const exchangeRateSchema = z
  .object({
    revision: z.number().int().min(1),
    dkkPerUsdTenThousandths: z.number().int().min(MIN_RATE).max(MAX_RATE),
    updatedAtUtc: z.string(),
    updatedByUserId: z.string(),
    history: z.array(historyEntrySchema),
  })
  .strict();

export type ExchangeRate = z.infer<typeof exchangeRateSchema>;

export class ExchangeRateAccessError extends Error {}

type Dependencies = { documents: Documents };

export class ExchangeRateService {
  private readonly deps: Dependencies;

  constructor(deps: Dependencies) {
    this.deps = deps;
  }

  async get(
    context: AccessContext,
    tenderId: string,
  ): Promise<ExchangeRate | null> {
    const files = await this.deps.documents.list(
      context,
      rateFiles(tenderId),
      ratePrefix(tenderId),
    );
    const latest = files
      .map((file) => ({
        file,
        revision: Number(RATE_PATTERN.exec(file.name)?.[1] ?? 0),
      }))
      .filter((item) => item.revision > 0)
      .sort((a, b) => b.revision - a.revision)[0];
    if (!latest) return null;
    return exchangeRateSchema.parse(
      await this.deps.documents.readJson(context, latest.file.id),
    );
  }

  async set(
    context: AccessContext,
    tenderId: string,
    input: { dkkPerUsdTenThousandths: number; expectedRevision: number },
  ): Promise<ExchangeRate> {
    if (context.role !== "master") {
      throw new ExchangeRateAccessError("Only an admin can change the rate.");
    }
    const parsed = exchangeRateInputSchema.parse(input);
    const current = await this.get(context, tenderId);
    if ((current?.revision ?? 0) !== parsed.expectedRevision) {
      throw new StorageError("conflict", "Reload before saving again.");
    }
    const now = new Date().toISOString();
    const revision = parsed.expectedRevision + 1;
    const saved: ExchangeRate = {
      revision,
      dkkPerUsdTenThousandths: parsed.dkkPerUsdTenThousandths,
      updatedAtUtc: now,
      updatedByUserId: context.userId,
      history: [
        ...(current?.history ?? []),
        {
          revision,
          from: current?.dkkPerUsdTenThousandths ?? null,
          to: parsed.dkkPerUsdTenThousandths,
          changedAtUtc: now,
          changedByUserId: context.userId,
        },
      ],
    };
    // The file name carries the revision, so a stale expectedRevision collides and conflicts.
    await this.deps.documents.putJson(
      context,
      rateFiles(tenderId),
      `${ratePrefix(tenderId)}${revision}.json`,
      saved,
    );
    return saved;
  }
}

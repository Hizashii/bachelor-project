// Sea import: lanes (origin country and city), carrier prices and the calculation.
// Money is integer minor units: USD in cents, DKK in øre. The exchange rate is DKK per USD
// in ten-thousandths (7.3 is 73000). The limits keep every sum below 2^53.

import { z } from "zod";

export const COUNTRY_CODES: readonly string[] = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR " +
  "BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ " +
  "EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW " +
  "GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY " +
  "KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV " +
  "MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY " +
  "QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG " +
  "TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
).split(" ");

export const SEA_UNIT_TYPES = ["dc20", "dc40", "hc40", "lcl"] as const;
export type SeaUnitType = (typeof SEA_UNIT_TYPES)[number];

const MAX_QUANTITY = 10_000;
const MAX_LANES = 2000;
const MAX_USD_CENTS = 1_000_000;
const MAX_CHARGE_ORE = 10_000_000;
export const MIN_RATE = 10_000;
export const MAX_RATE = 999_999;

const quantity = z.number().int().min(0).max(MAX_QUANTITY);
const usd = z.number().int().min(1).max(MAX_USD_CENTS).nullable();
const charge = z.number().int().min(0).max(MAX_CHARGE_ORE);
const text = z.string().trim().min(1).max(200);

export const seaLaneInputSchema = z
  .object({
    countryCode: z
      .string()
      .refine((code) => COUNTRY_CODES.includes(code), "Choose a country."),
    city: z.string().trim().min(1).max(100),
    quantities: z
      .object({
        dc20: quantity,
        dc40: quantity,
        hc40: quantity,
        lclCbm: quantity,
      })
      .strict(),
  })
  .strict();

export const seaLaneSchema = seaLaneInputSchema.extend({
  id: z.string().uuid(),
});

export const seaLanePriceSchema = z
  .object({
    laneId: z.string().uuid(),
    usdCents: z.object({ dc20: usd, dc40: usd, hc40: usd, lcl: usd }).strict(),
    charges: z
      .object({
        terminalPerCbm: charge,
        tadPer20ft: charge,
        terminalPerContainer: charge,
        blFee: charge,
        customs: charge,
        deliveryPerCbm: charge,
        deliveryPerContainer: charge,
      })
      .strict(),
  })
  .strict();

export const seaBidInputSchema = z
  .object({
    carrierName: text,
    departureFrequency: text,
    transitTime: text,
    lanes: z.array(seaLanePriceSchema).min(1).max(MAX_LANES),
  })
  .strict();

export const seaBidSchema = seaBidInputSchema.extend({
  tenderId: z.string().uuid(),
  carrierCompanyId: z.string().min(1),
  versionNumber: z.number().int().min(1),
  submittedAtUtc: z.string(),
});

export const exchangeRateInputSchema = z
  .object({
    dkkPerUsdTenThousandths: z.number().int().min(MIN_RATE).max(MAX_RATE),
    expectedRevision: z.number().int().min(0),
  })
  .strict();

export const SEA_MAX_LANES = MAX_LANES;

// The largest values a sea template cell may hold, so a file can be refused with a clear message.
export const SEA_LIMITS = {
  cityLength: 100,
  quantity: MAX_QUANTITY,
  usdCents: MAX_USD_CENTS,
  chargeOre: MAX_CHARGE_ORE,
} as const;

export type SeaLaneInput = z.infer<typeof seaLaneInputSchema>;
export type SeaLane = z.infer<typeof seaLaneSchema>;
export type SeaLanePrice = z.infer<typeof seaLanePriceSchema>;
export type SeaBidInput = z.infer<typeof seaBidInputSchema>;
export type SeaBid = z.infer<typeof seaBidSchema>;

type ByType<T> = Record<SeaUnitType, T>;

export type SeaLaneResult = {
  laneId: string;
  perUnitOre: ByType<number | null>;
  totalOre: ByType<number | null>;
  laneTotalOre: number;
  missing: SeaUnitType[];
};

const TAD_UNITS: Record<Exclude<SeaUnitType, "lcl">, bigint> = {
  dc20: 1n,
  dc40: 2n,
  hc40: 2n,
};

function quantityOf(lane: SeaLane, type: SeaUnitType): number {
  return type === "lcl" ? lane.quantities.lclCbm : lane.quantities[type];
}

// Charges added per unit, in øre. Containers pay the container charges; LCL only the per-cbm ones.
function fixedOre(price: SeaLanePrice, type: SeaUnitType): bigint {
  const { charges } = price;
  if (type === "lcl") {
    return BigInt(charges.terminalPerCbm + charges.deliveryPerCbm);
  }
  return (
    BigInt(
      charges.terminalPerContainer +
        charges.blFee +
        charges.customs +
        charges.deliveryPerContainer,
    ) +
    TAD_UNITS[type] * BigInt(charges.tadPer20ft)
  );
}

const RATE_SCALE = 10_000n;

function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

export function calculateSeaLane(
  lane: SeaLane,
  price: SeaLanePrice | undefined,
  rate: number,
): SeaLaneResult {
  const perUnitOre = {} as ByType<number | null>;
  const totalOre = {} as ByType<number | null>;
  const missing: SeaUnitType[] = [];
  let laneTotal = 0n;
  for (const type of SEA_UNIT_TYPES) {
    const cents = price?.usdCents[type] ?? null;
    const units = quantityOf(lane, type);
    if (!price || cents === null) {
      perUnitOre[type] = null;
      totalOre[type] = null;
      if (units > 0) missing.push(type);
      continue;
    }
    const scaled =
      BigInt(cents) * BigInt(rate) + fixedOre(price, type) * RATE_SCALE;
    const total = roundHalfUp(BigInt(units) * scaled, RATE_SCALE);
    perUnitOre[type] = Number(roundHalfUp(scaled, RATE_SCALE));
    totalOre[type] = Number(total);
    laneTotal += total;
  }
  return {
    laneId: lane.id,
    perUnitOre,
    totalOre,
    laneTotalOre: Number(laneTotal),
    missing,
  };
}

export function calculateSeaBid(
  lanes: SeaLane[],
  bid: SeaBidInput,
  rate: number,
): { lanes: SeaLaneResult[]; totalOre: number; complete: boolean } {
  const results = lanes.map((lane) =>
    calculateSeaLane(
      lane,
      bid.lanes.find((price) => price.laneId === lane.id),
      rate,
    ),
  );
  return {
    lanes: results,
    totalOre: results.reduce((sum, result) => sum + result.laneTotalOre, 0),
    complete: results.every((result) => result.missing.length === 0),
  };
}

// Two lanes with the same key are the same origin; the city is compared as typed text.
export function seaLaneKey(countryCode: string, city: string): string {
  return `${countryCode}|${city.trim().normalize("NFC").toLocaleLowerCase()}`;
}

// Exchange rates are shown as decimals but sent as whole ten-thousandths of a DKK per USD.

import { MAX_RATE, MIN_RATE } from "@freight-desk/shared";
import type { Locale } from "../../i18n";

export function parseRate(input: string): number | null {
  const match = /^(\d{1,2})(?:[.,](\d{1,4}))?$/.exec(input.trim());
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(4, "0"));
  const value = whole * 10_000 + fraction;
  return value >= MIN_RATE && value <= MAX_RATE ? value : null;
}

export function formatRate(tenThousandths: number, locale: Locale): string {
  const text = (tenThousandths / 10_000).toFixed(4);
  return locale === "da" ? text.replace(".", ",") : text;
}

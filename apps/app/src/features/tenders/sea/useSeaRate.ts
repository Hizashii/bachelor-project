// The exchange rate of one sea tender: read by everyone on the tender, saved by an admin.

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "../../../api/client";
import { parseRate } from "../../exchange/exchangeRateFormat";
import { type ExchangeRate, loadRate, saveRate } from "./seaApi";

export function useSeaRate(tenderId: string, invalid: string) {
  const [rate, setRate] = useState<ExchangeRate | null>(null);
  const [message, setMessage] = useState("");

  const reload = useCallback(
    () => loadRate(tenderId).then(setRate, () => setRate(null)),
    [tenderId],
  );
  useEffect(() => void reload(), [reload]);

  async function save(text: string) {
    const parsed = parseRate(text);
    if (parsed === null) return setMessage(invalid);
    try {
      setRate(await saveRate(tenderId, parsed, rate?.revision ?? 0));
      setMessage("");
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : invalid);
      if (error instanceof ApiError && error.status === 409) await reload();
    }
  }

  return { rate, message, save };
}

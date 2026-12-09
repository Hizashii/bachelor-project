// What staff see on the right side of the sheet once the bids are closed: one carrier's
// submitted prices at a time, read-only. Before that the bids are sealed and nothing is loaded.

import { useEffect, useMemo, useState } from "react";
import { loadSeaComparison } from "./seaApi";
import type { SeaComparisonView } from "./seaHelpers";
import { entriesFromBid } from "./useSeaPrices";

export function useSeaCarrierView(tenderId: string, enabled: boolean) {
  const [view, setView] = useState<SeaComparisonView>();
  const [carrierId, setCarrierId] = useState("");

  useEffect(() => {
    if (!enabled) return;
    void loadSeaComparison(tenderId)
      .then((loaded) => {
        setView(loaded);
        setCarrierId(
          (current) => current || loaded.candidates[0]?.carrierCompanyId || "",
        );
      })
      .catch(() => undefined);
  }, [tenderId, enabled]);

  const candidates = view?.candidates ?? [];
  const chosen = candidates.find((item) => item.carrierCompanyId === carrierId);
  const prices = useMemo(
    () =>
      chosen
        ? {
            entries: entriesFromBid(chosen.bid),
            result: chosen.result,
            invalid: new Set<string>(),
            setPrice: () => undefined,
          }
        : null,
    [chosen],
  );
  return { candidates, carrierId, setCarrierId, prices };
}

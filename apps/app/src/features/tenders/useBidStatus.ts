// Fetches the staff-only bid status once. The tender is not a live bidding screen.
// It carries no prices, so it is safe to show while bids are sealed.

import { useEffect, useState } from "react";
import { apiFetch } from "../../api/client";

export type BidStatus = {
  carrierCompanyId: string;
  versionNumber: number;
  submittedAtUtc: string | null;
};

export function useBidStatus(tenderId: string, active: boolean) {
  const [status, setStatus] = useState<BidStatus[]>([]);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    async function refresh() {
      if (document.hidden) return;
      try {
        const next = await apiFetch<BidStatus[]>(
          `/api/tenders/${tenderId}/bid-status`,
        );
        if (stopped) return;
        setStatus(next);
        setUpdatedAt(new Date());
      } catch {
        // The next refresh tries again.
      }
    }
    void refresh();
    return () => {
      stopped = true;
    };
  }, [tenderId, active]);

  return { status, updatedAt };
}

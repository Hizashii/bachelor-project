import type { Tender, TenderDraftInput } from "@freight-desk/shared";

export type TenderRecord = {
  tender: Tender;
  etag: string;
  fileId: string;
};

export const tenderCurrencies = ["EUR", "USD", "DKK"] as const;
export const shipmentBases = ["LDM", "CBM", "pallet"] as const;
export const transportModes = ["road", "sea", "air"] as const;

// Returns the matching option, or null when the select holds something else (e.g. the empty choice).
export function pickOption<T extends string>(
  options: readonly T[],
  value: string,
): T | null {
  return options.find((option) => option === value) ?? null;
}

// The currency is empty until the user chooses one; validation blocks saving before that.
export type TenderDraftValues = Pick<
  TenderDraftInput,
  | "name"
  | "customerReference"
  | "displayTimeZone"
  | "deliveryType"
  | "transportMode"
  | "roundNumber"
  | "deadlineUtc"
  | "shipmentBasis"
> & { currency: TenderDraftInput["currency"] | "" };

export const emptyTenderDraft: TenderDraftValues = {
  name: "",
  customerReference: "",
  displayTimeZone: "",
  currency: "",
  deliveryType: null,
  transportMode: "road",
  roundNumber: 1,
  deadlineUtc: null,
  shipmentBasis: null,
};

export function draftInputOf(values: TenderDraftValues): TenderDraftInput {
  if (values.currency === "") throw new Error("A currency is required.");
  return {
    ...values,
    currency: values.currency,
    vatTreatment: null,
    vatRateBasisPoints: null,
    zonePolicy: null,
    evaluation: null,
    shipmentTemplate: null,
    carrierRateTemplate: null,
    // Express/economy and LDM/CBM describe road freight; a sea tender is priced per lane.
    shipmentBasis: values.transportMode === "sea" ? null : values.shipmentBasis,
    // Express/economy is only a road choice.
    deliveryType: values.transportMode === "road" ? values.deliveryType : null,
    transportMode: values.transportMode,
    roundNumber: values.roundNumber,
  };
}

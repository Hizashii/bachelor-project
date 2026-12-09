import { describe, expect, it } from "vitest";
import { draftInputOf, emptyTenderDraft } from "./tenderTypes";

const filled = {
  ...emptyTenderDraft,
  name: "T",
  customerReference: "R",
  currency: "DKK" as const,
  deliveryType: "express" as const,
  shipmentBasis: "LDM" as const,
};

describe("draftInputOf", () => {
  it("keeps the express/economy and LDM/CBM choices on a road tender", () => {
    const input = draftInputOf({ ...filled, transportMode: "road" });
    expect(input.deliveryType).toBe("express");
    expect(input.shipmentBasis).toBe("LDM");
  });

  it("sends neither on a sea tender", () => {
    const input = draftInputOf({ ...filled, transportMode: "sea" });
    expect(input.deliveryType).toBeNull();
    expect(input.shipmentBasis).toBeNull();
    expect(input.transportMode).toBe("sea");
  });

  it("sends no delivery type on an air tender", () => {
    const input = draftInputOf({ ...filled, transportMode: "air" });
    expect(input.deliveryType).toBeNull();
    expect(input.transportMode).toBe("air");
  });
});
